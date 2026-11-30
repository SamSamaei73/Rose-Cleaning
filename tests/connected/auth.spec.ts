import { test, expect, request as contexts } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
const baseURL = "http://localhost:3000";
async function mailLink(email: string, subject: string) {
  let messageId = "";
  await expect
    .poll(
      async () => {
        const result = await fetch("http://localhost:54324/api/v1/messages");
        const data = (await result.json()) as {
          messages: {
            ID: string;
            Subject: string;
            To: { Address: string }[];
          }[];
        };
        messageId =
          data.messages.find(
            (m) =>
              m.To.some((t) => t.Address === email) &&
              m.Subject.toLowerCase().includes(subject),
          )?.ID || "";
        return Boolean(messageId);
      },
      { timeout: 15000 },
    )
    .toBe(true);
  const message = (await (
    await fetch(`http://localhost:54324/api/v1/message/${messageId}`)
  ).json()) as { HTML: string; Text: string };
  const match = (message.HTML || message.Text).match(
    /https?:\/\/[^"\s<>]+\/auth\/v1\/verify\?[^"\s<>]+/,
  );
  if (!match)
    throw new Error("Verification link not found in local SMTP message.");
  const url = match[0].replaceAll("&amp;", "&");
  if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname))
    throw new Error("Local tests cannot follow external authentication links.");
  return url;
}
test("email verification, password recovery, magic link and persistent logout", async () => {
  const client = await contexts.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL },
  });
  const email = `verify-${randomUUID()}@rose.test`,
    password = randomBytes(24).toString("base64url"),
    replacement = randomBytes(24).toString("base64url");
  const signup = await client.post("/api/auth", {
    data: {
      action: "signup",
      name: "Local Verification Customer",
      email,
      password,
      next: "/dashboard/services/regular",
      termsAccepted: true,
      termsVersion: "2026-11-11",
    },
  });
  expect(signup.status()).toBe(200);
  expect((await signup.json()).verification).toBe(true);
  expect(
    (
      await client.post("/api/auth", {
        data: { action: "login", email, password },
      })
    ).status(),
  ).toBe(400);
  const verify = await client.get(await mailLink(email, "confirm"));
  expect(verify.ok()).toBe(true);
  const login = await client.post("/api/auth", {
    data: {
      action: "login",
      email,
      password,
      next: "/dashboard/services/regular",
    },
  });
  expect(login.status()).toBe(200);
  expect((await login.json()).redirect).toContain("/complete-profile");
  expect((await client.get("/api/account/export")).status()).toBe(200);
  expect(
    (
      await client.post("/api/auth", { data: { action: "forgot", email } })
    ).status(),
  ).toBe(429);
  await new Promise((resolve) => setTimeout(resolve, 61000));
  expect(
    (
      await client.post("/api/auth", { data: { action: "forgot", email } })
    ).status(),
  ).toBe(200);
  const recovery = await client.get(await mailLink(email, "reset"));
  expect(recovery.ok()).toBe(true);
  expect(
    (
      await client.post("/api/auth", {
        data: { action: "reset", password: replacement },
      })
    ).status(),
  ).toBe(200);
  expect(
    (await client.post("/api/auth", { data: { action: "logout" } })).status(),
  ).toBe(200);
  expect((await client.get("/api/account/export")).status()).toBe(401);
  expect(
    (
      await client.post("/api/auth", {
        data: { action: "login", email, password: replacement },
      })
    ).status(),
  ).toBe(200);
  await client.post("/api/auth", { data: { action: "logout" } });
  await new Promise((resolve) => setTimeout(resolve, 61000));
  expect(
    (
      await client.post("/api/auth", {
        data: { action: "magic", email, next: "/dashboard" },
      })
    ).status(),
  ).toBe(200);
  const magic = await client.get(await mailLink(email, "sign-in"));
  expect(magic.ok()).toBe(true);
  expect((await client.get("/api/account/export")).status()).toBe(200);
  await client.dispose();
});

import { test, expect } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
test("mobile service selection and complete request form", async ({
  browser,
}) => {
  const handoff = JSON.parse(
    await readFile(".local/staff-credentials-once.json", "utf8"),
  ) as {
    accounts: { email: string; role: string; temporaryPassword: string }[];
  };
  const account = handoff.accounts.find((a) => a.role === "customer");
  if (!account) throw new Error("Seed the local customer fixture first.");
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { origin: "http://localhost:3000" },
  });
  const page = await context.newPage();
  const login = await context.request.post("http://localhost:3000/api/auth", {
    data: {
      action: "login",
      email: account.email,
      password: account.temporaryPassword,
    },
  });
  expect(login.status()).toBe(200);
  await mkdir(".local/managed-qa", { recursive: true });
  await page.goto("http://localhost:3000/dashboard/services");
  await expect(
    page.getByRole("heading", { name: "Choose your clean" }),
  ).toBeVisible();
  await page.screenshot({
    path: ".local/managed-qa/services-mobile.png",
    fullPage: true,
  });
  await page.goto("http://localhost:3000/dashboard/services/regular");
  await expect(
    page.getByRole("heading", { name: "Let’s find your kind of clean" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByLabel("Cleaning frequency").selectOption("weekly");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByLabel("Anything you’d like Rose to know?")
    .fill("Fictional mobile request verification.");
  // Intermittently lost when Continue is pressed instantly after typing;
  // wait for the value to register (see docs/UI-AUDIT.md open risks).
  await expect(page.getByLabel("Anything you’d like Rose to know?")).toHaveValue(
    "Fictional mobile request verification.",
  );
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page
    .getByLabel("Your Rose cleaner")
    .selectOption("60000000-0000-4000-8000-000000000002");
  const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  await page.getByLabel("Week starting", { exact: true }).fill(date);
  await page.locator(".availability-week button").first().click();
  const morning = page.getByRole("button", { name: /Morning 09:00/ });
  await expect(morning).toBeEnabled({ timeout: 15000 });
  await morning.click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    page.getByText("Morgan (local demo)", { exact: false }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: ".local/managed-qa/request-review-mobile.png",
    fullPage: true,
  });
  await page
    .getByRole("checkbox", { name: /I have reviewed the details/ })
    .check();
  const send = page.getByRole("button", { name: "Send cleaning request" });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page).toHaveURL(/dashboard\/bookings\/.+received=1/);
  await expect(
    page.getByText("Request received — awaiting confirmation from Rose.", {
      exact: true,
    }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText("Fictional mobile request verification.", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: ".local/managed-qa/booking-mobile.png",
    fullPage: true,
  });
  await page.goto("http://localhost:3000/admin/login");
  await expect(
    page.getByRole("heading", { name: "Staff login", exact: true }),
  ).toBeVisible();
  await context.close();
});

import { test, expect, request as contexts } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

// Local Supabase only (enforced by playwright.connected.config.ts).
const origin = "http://localhost:3000";
const version = "2026-11-11";
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const acceptances = async (email: string) => {
  const { data: profile } = await db
    .from("profiles")
    .select("id")
    .eq("email", email)
    .maybeSingle();
  if (!profile) return [];
  const { data, error } = await db
    .from("terms_acceptances")
    .select("terms_version,content_sha256,flow,accepted_at")
    .eq("user_id", profile.id);
  if (error) throw error;
  return data;
};
const signupBody = (email: string, extra: Record<string, unknown>) => ({
  action: "signup",
  name: "Local Terms Test",
  email,
  password: randomBytes(24).toString("base64url"),
  next: "/dashboard",
  ...extra,
});

test("registration API enforces Terms acceptance and records evidence", async () => {
  const client = await contexts.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const missingEmail = `terms-missing-${randomUUID()}@rose.test`;
  const missing = await client.post("/api/auth", {
    data: signupBody(missingEmail, {}),
  });
  expect(missing.status()).toBe(400);
  expect((await missing.json()).error).toBe(
    "Please accept the Terms and Conditions to create your account.",
  );
  const unticked = await client.post("/api/auth", {
    data: signupBody(missingEmail, {
      termsAccepted: false,
      termsVersion: version,
    }),
  });
  expect(unticked.status()).toBe(400);
  const stale = await client.post("/api/auth", {
    data: signupBody(missingEmail, {
      termsAccepted: true,
      termsVersion: "2020-01-01",
    }),
  });
  expect(stale.status()).toBe(409);
  expect((await stale.json()).code).toBe("TERMS_VERSION_STALE");
  // No account was created by any rejected attempt.
  const { data: noProfile } = await db
    .from("profiles")
    .select("id")
    .eq("email", missingEmail)
    .maybeSingle();
  expect(noProfile).toBeNull();

  const googleWithout = await client.post("/api/auth", {
    data: { action: "google", intent: "signup", next: "/dashboard" },
  });
  expect(googleWithout.status()).toBe(400);

  const email = `terms-ok-${randomUUID()}@rose.test`;
  const before = Date.now();
  const ok = await client.post("/api/auth", {
    data: signupBody(email, { termsAccepted: true, termsVersion: version }),
  });
  expect(ok.status(), await ok.text()).toBe(200);
  const records = await acceptances(email);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({ terms_version: version, flow: "email_signup" });
  expect(records[0].content_sha256).toMatch(/^[0-9a-f]{64}$/);
  expect(new Date(records[0].accepted_at).getTime()).toBeGreaterThan(
    before - 60000,
  );
  await client.dispose();
});

test("onboarding cannot bypass acceptance for accounts without a record", async () => {
  const email = `terms-onboard-${randomUUID()}@rose.test`;
  const password = randomBytes(24).toString("base64url");
  // Simulates an identity created outside the signup form (for example Google
  // sign-in from the login page) or an account created before publication.
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Local Terms Onboarding" },
  });
  expect(created.error).toBeNull();
  expect(await acceptances(email)).toHaveLength(0);
  const client = await contexts.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const login = await client.post("/api/auth", {
    data: { action: "login", email, password, next: "/dashboard" },
  });
  expect(login.status()).toBe(200);
  expect((await login.json()).redirect).toContain("/complete-profile");
  const profile = {
    profile: { full_name: "Local Terms Onboarding", phone: "07700900123" },
    address: {
      label: "Home",
      line1: "10 Local Terms Road",
      line2: "",
      city: "London",
      postcode: "SW1A 1AA",
      property_notes: "",
      is_default: true,
    },
    next: "/dashboard",
  };
  const without = await client.post("/api/account/onboarding", {
    data: profile,
  });
  expect(without.status()).toBe(400);
  const stale = await client.post("/api/account/onboarding", {
    data: { ...profile, termsAccepted: true, termsVersion: "2020-01-01" },
  });
  expect(stale.status()).toBe(409);
  expect(await acceptances(email)).toHaveLength(0);
  // Protected features stay unavailable until acceptance is saved.
  // The dashboard streams, so its redirect to onboarding is in the document.
  const page = await client.get("/dashboard");
  expect(await page.text()).toContain("/complete-profile?next=%2Fdashboard");
  const accepted = await client.post("/api/account/onboarding", {
    data: { ...profile, termsAccepted: true, termsVersion: version },
  });
  expect(accepted.status(), await accepted.text()).toBe(200);
  const records = await acceptances(email);
  expect(records).toHaveLength(1);
  expect(records[0].flow).toBe("onboarding");
  await client.dispose();
  await db.auth.admin.deleteUser(created.data.user!.id);
});

test("signup form requires the unticked checkbox and keeps entered details", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${origin}/signup`);
  const checkbox = page.getByRole("checkbox", {
    name: "I have read and agree to the Terms and Conditions",
  });
  await expect(checkbox).not.toBeChecked();
  const email = `terms-ui-${randomUUID()}@rose.test`;
  const password = randomBytes(18).toString("base64url");
  await page.getByLabel("Full name").fill("Local Terms UI");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Repeat password").fill(password);

  // The link opens the document separately; the form keeps its values and
  // following the link does not tick the box.
  const [terms] = await Promise.all([
    context.waitForEvent("page"),
    page
      .getByRole("link", { name: "Terms and Conditions (opens in a new tab)" })
      .click(),
  ]);
  await terms.waitForLoadState();
  expect(new URL(terms.url()).pathname).toBe("/terms");
  await expect(terms.getByRole("heading", { level: 2, name: /^25\. Contact Us$/ })).toBeVisible();
  await terms.close();
  await expect(checkbox).not.toBeChecked();
  await expect(page.getByLabel("Email address")).toHaveValue(email);

  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(
    page.getByText("Please accept the Terms and Conditions to create your account."),
  ).toBeVisible();
  await expect(checkbox).toBeFocused();
  await expect(page.getByLabel("Full name")).toHaveValue("Local Terms UI");
  await expect(page.getByLabel("Email address")).toHaveValue(email);
  expect(await acceptances(email)).toHaveLength(0);

  await page.keyboard.press("Space");
  await expect(checkbox).toBeChecked();
  await expect(
    page.getByText("Please accept the Terms and Conditions to create your account."),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByText(/Check .* for a verification link/)).toBeVisible();
  await expect.poll(async () => (await acceptances(email)).length).toBe(1);
  await context.close();
});

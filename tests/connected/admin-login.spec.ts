import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

test("staff can sign in through either local address and complete first-use password change", async ({
  browser,
}) => {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const email = `admin-login-${randomUUID()}@rose.test`;
  let password = randomBytes(24).toString("base64url");
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;

  try {
    const role = await db.from("staff_members").insert({
      user_id: userId,
      role: "admin",
      must_change_password: true,
    });
    expect(role.error).toBeNull();
    const origins =
      process.env.ROSE_TEST_PRODUCTION === "true"
        ? ["http://localhost:3000"]
        : ["http://127.0.0.1:3000", "http://localhost:3000"];
    for (const origin of origins) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      try {
        const page = await context.newPage();
        await page.goto(`${origin}/admin/login`);
        // Wait for the loading surface to release the form, as a real user would.
        await page.getByLabel("Email address", { exact: true }).click();
        await page.getByLabel("Email address", { exact: true }).fill(email);
        const input = page.getByLabel("Password", { exact: true });
        await input.fill("Preview visibility only");
        await page
          .getByRole("button", { name: "Show password", exact: true })
          .click();
        await expect(input).toHaveAttribute("type", "text");
        await expect(input).toHaveValue("Preview visibility only");
        await page
          .getByRole("button", { name: "Hide password", exact: true })
          .press("Space");
        await expect(input).toHaveAttribute("type", "password");
        await expect(page).toHaveURL(`${origin}/admin/login`);
        await input.fill(password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();

        if (origin === origins[0]) {
          await expect(page).toHaveURL(`${origin}/admin/change-password`, {
            timeout: 30000,
          });
          password = randomBytes(24).toString("base64url");
          await page.getByLabel("Password", { exact: true }).click();
          await page.getByLabel("Password", { exact: true }).fill(password);
          await page
            .getByRole("button", { name: "Update password", exact: true })
            .click();
        }
        await expect(page).toHaveURL(`${origin}/admin`, { timeout: 30000 });
        await expect(page.locator("h1")).toHaveText("Overview");
        await expect(page.locator("footer")).toHaveCount(0);
        await expect(
          page
            .getByRole("navigation", { name: "Staff navigation" })
            .getByRole("link"),
        ).toHaveCount(6);
        await expect(
          page.getByRole("heading", { name: "Customers across London" }),
        ).toBeVisible();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        await page.reload();
        await expect(page).toHaveURL(`${origin}/admin`);
        const state = await db
          .from("staff_members")
          .select("must_change_password")
          .eq("user_id", userId)
          .single();
        expect(state.data?.must_change_password).toBe(false);
      } finally {
        await context.close();
      }
    }
  } finally {
    // Only the disposable local test identity is removed; owner accounts are untouched.
    const removed = await db.auth.admin.deleteUser(userId);
    expect(removed.error).toBeNull();
  }
});

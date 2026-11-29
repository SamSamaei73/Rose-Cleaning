import { test, expect } from "@playwright/test";

test("19 production explains local-only staff identities without creating a session", async ({ browser, baseURL }) => {
  for (const email of ["admin@rose.test", "superadmin@rose.test"]) {
    const context = await browser.newContext({ baseURL });
    try {
      const page = await context.newPage();
      await page.goto("/admin/login");
      await page.getByLabel("Email address", { exact: true }).click();
      await page.getByLabel("Email address", { exact: true }).fill(email);
      // No real credential is needed: production must reject this local identity
      // before forwarding a password to its unrelated Auth user store.
      await page.getByLabel("Password", { exact: true }).fill("local-account-check-only");
      const pending = page.waitForResponse(r => r.url().endsWith("/api/auth") && r.request().method() === "POST");
      await page.getByRole("button", { name: "Log in", exact: true }).click();
      const response = await pending;
      expect(response.status()).toBe(400);
      expect((await response.json()).details.code).toBe("LOCAL_ACCOUNT_ONLY");
      await expect(page.getByText("This is a local development account. Use your production staff email to sign in to this website.", { exact: true })).toBeVisible();
      expect((await context.cookies()).some(c => c.name.includes("auth-token"))).toBe(false);
      expect((await context.request.get("/api/admin/notifications")).status()).toBe(401);
    } finally { await context.close(); }
  }
});

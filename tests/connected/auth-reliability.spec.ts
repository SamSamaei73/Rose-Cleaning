import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

test("staff activation, both roles, session refresh, logout and customer isolation", async ({ browser, baseURL }) => {
  const origin = baseURL!;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const ids: string[] = [];
  try {
    for (const role of ["admin", "super_admin", "customer"] as const) {
      const email = `auth-reliability-${role}-${randomUUID()}@rose.test`;
      let password = randomBytes(24).toString("base64url");
      const generated = await db.auth.admin.generateLink({ type: "signup", email, password, options: { data: { full_name: "LOCAL AUTH RELIABILITY TEST", role: "super_admin" } } });
      expect(generated.error).toBeNull();
      const id = generated.data.user!.id;
      ids.push(id);
      if (role !== "customer") expect((await db.from("staff_members").insert({ user_id: id, role, must_change_password: true })).error).toBeNull();
      const context = await browser.newContext({ baseURL: origin, extraHTTPHeaders: { origin } });
      try {
        const page = await context.newPage();
        await page.goto(`/auth/callback?type=signup&token_hash=${encodeURIComponent(generated.data.properties!.hashed_token)}&next=/admin`);
        if (role !== "customer") {
          await expect(page).toHaveURL(`${origin}/admin/change-password`);
          password = randomBytes(24).toString("base64url");
          await page.getByLabel("Password", { exact: true }).click();
          await page.getByLabel("Password", { exact: true }).fill(password);
          await page.getByRole("button", { name: "Update password", exact: true }).click();
          await expect(page.locator("h1")).toHaveText("Overview");
        }
        await context.request.post("/api/auth", { data: { action: "logout" } });
        await page.goto("/admin/login");
        await page.getByLabel("Email address", { exact: true }).click();
        await page.getByLabel("Email address", { exact: true }).fill(email);
        await page.getByLabel("Password", { exact: true }).fill(password);
        const pending = page.waitForResponse(r => r.url().endsWith("/api/auth") && r.request().method() === "POST");
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        const response = await pending;
        if (role === "customer") {
          expect(response.status()).toBe(403);
          expect((await response.json()).details.code).toBe("STAFF_ACCESS_REQUIRED");
          expect((await context.request.get("/api/admin/notifications")).status()).toBe(401);
          continue;
        }
        expect(response.status()).toBe(200);
        await expect(page).toHaveURL(`${origin}/admin`);
        await expect(page.locator("h1")).toHaveText("Overview");
        await page.reload();
        await expect(page.locator("h1")).toHaveText("Overview");
        const cookies = (await context.cookies()).filter(c => c.name.includes("auth-token"));
        expect(cookies.length).toBeGreaterThan(0);
        expect(cookies.every(c => c.httpOnly && c.sameSite === "Lax")).toBe(true);
        // Simulate expiry of a real issued session; refresh must use the real
        // refresh token and persist a replacement cookie without logging either.
        const encoded = cookies.sort((a, b) => a.name.localeCompare(b.name)).map(c => c.value).join("");
        expect(encoded.startsWith("base64-")).toBe(true);
        const session = JSON.parse(Buffer.from(encoded.slice(7), "base64url").toString());
        session.expires_at = Math.floor(Date.now() / 1000) - 3600;
        const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
        // Test identities have small metadata, so their session fits one cookie.
        expect(cookies).toHaveLength(1);
        await context.addCookies([{ ...cookies[0], value }]);
        await page.goto("/admin/bookings");
        await expect(page).toHaveURL(`${origin}/admin/bookings`);
        expect((await context.cookies()).find(c => c.name === cookies[0].name)?.value !== value, "The refreshed session must replace its cookie").toBe(true);
        expect((await context.request.get("/api/admin/notifications")).status()).toBe(200);
        if (role === "admin") {
          for (const [path, data] of [
            ["archive", { entity: "cleaners", id: randomUUID() }],
            ["roles", { userId: id, role: "super_admin", disabled: false }],
          ] as const) expect((await context.request.post(`/api/admin/${path}`, { data })).status()).toBe(403);
        }
        expect((await context.request.post("/api/auth", { data: { action: "logout" } })).status()).toBe(200);
        await page.goto("/admin/bookings");
        await expect(page).toHaveURL(`${origin}/admin/login`);
        expect((await context.request.get("/api/admin/notifications")).status()).toBe(401);
      } finally { await context.close(); }
    }
  } finally {
    for (const id of ids) expect((await db.auth.admin.deleteUser(id)).error).toBeNull();
  }
});

import { test, expect, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";

test("private support persists guest/customer messages and live staff replies", async ({ browser, baseURL }) => {
  test.setTimeout(240000);
  if (process.env.EMAIL_SEND_ENABLED === "true") throw new Error("Disable external email for this local test.");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const users: string[] = [], contexts: BrowserContext[] = [], conversations: string[] = [], guestSessions: string[] = [];
  const tag = randomUUID().slice(0, 8);
  async function context(role?: "admin" | "customer") {
    const ctx = await browser.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL! } });
    contexts.push(ctx);
    if (role) {
      const email = `chat-${role}-${randomUUID()}@rose.test`, password = randomBytes(24).toString("base64url");
      const created = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: `LOCAL SUPPORT TEST ${tag}` } });
      expect(created.error).toBeNull();
      const id = created.data.user!.id;
      users.push(id);
      if (role === "admin") expect((await db.from("staff_members").insert({ user_id: id, role, must_change_password: false })).error).toBeNull();
      expect((await ctx.request.post("/api/auth", { data: { action: "login", email, password, next: role === "admin" ? "/admin" : "/dashboard" } })).status()).toBe(200);
    }
    return ctx;
  }
  try {
    const admin = await context("admin"), customer = await context("customer"), guest = await context(), stranger = await context();
    const page = await admin.newPage();
    page.setDefaultTimeout(15000);
    for (const [kind, owner] of [["customer", customer], ["guest", guest]] as const) {
      const id = randomUUID(), subject = `LOCAL ${kind} support ${tag}`;
      conversations.push(id);
      const input = { idempotencyKey: id, subject, body: `Question from ${kind}`, website: "" };
      expect((await owner.request.post("/api/support", { data: input })).status()).toBe(200);
      expect((await owner.request.post("/api/support", { data: input })).status()).toBe(200);
      const saved = await db.from("support_conversations").select("guest_session_id").eq("id", id).single();
      expect(saved.error).toBeNull();
      if (saved.data?.guest_session_id) guestSessions.push(saved.data.guest_session_id);
      expect((await db.from("support_messages").select("id", { count: "exact" }).eq("conversation_id", id)).count).toBe(1);
      expect((await stranger.request.get(`/api/support/${id}`)).status()).toBe(404);
      expect((await stranger.request.get(`/api/support/events?conversation=${id}`)).status()).toBe(404);
      expect((await stranger.request.post(`/api/support/${id}/message`, { data: { body: "Unauthorised", idempotencyKey: randomUUID() } })).status()).toBe(404);
      expect((await owner.request.post(`/api/support/${id}/manage`, { data: { status: "closed", assignToMe: true } })).status()).toBe(403);

      const inbox = await admin.request.get("/api/support");
      expect((await inbox.json()).conversations.some((c: { id: string; unread: number }) => c.id === id && c.unread === 1)).toBe(true);
      await page.goto(`/admin/support?conversation=${id}`);
      await expect(page.getByRole("heading", { name: "Messages", exact: true })).toBeVisible();
      await expect(page.getByRole("log")).toContainText(`Question from ${kind}`);
      await expect(page.getByLabel("I am available for live support")).toBeVisible();

      const ownerPage = await owner.newPage();
      ownerPage.setDefaultTimeout(15000);
      if (kind === "customer") await ownerPage.goto(`/dashboard/support?conversation=${id}`);
      else {
        await ownerPage.goto("/");
        await ownerPage.getByRole("button", { name: /^Rose support/ }).click();
      }
      const conversationButton = ownerPage.getByRole("button", { name: new RegExp(subject) });
      await conversationButton.click();
      await expect(ownerPage.getByRole("log")).toContainText(`Question from ${kind}`);

      const message = `Human staff reply to ${kind} ${tag}`;
      await page.getByLabel("Message", { exact: true }).fill(message);
      await expect(page.getByLabel("Message", { exact: true })).toHaveValue(message);
      const [sent] = await Promise.all([
        page.waitForResponse(r => r.url().endsWith(`/support/${id}/message`) && r.request().method() === "POST", { timeout: 20000 }),
        page.getByRole("button", { name: "Send message", exact: true }).click(),
      ]);
      expect(sent.status()).toBe(200);
      await expect(ownerPage.getByRole("log")).toContainText(message, { timeout: 15000 });
      await page.reload();
      await expect(page.getByRole("log")).toContainText(message);
      expect((await (await owner.request.get(`/api/support/${id}`)).json()).messages).toHaveLength(2);

      expect((await admin.request.post(`/api/support/${id}/manage`, { data: { status: "closed", assignToMe: true } })).status()).toBe(200);
      const closed = await (await owner.request.get(`/api/support/${id}`)).json();
      expect(closed.conversation.status).toBe("closed");
      expect(closed.conversation.assigned_to).toBe(users[0]);
      expect((await owner.request.post(`/api/support/${id}/message`, { data: { body: "After closing", idempotencyKey: randomUUID() } })).status()).toBe(409);
      expect((await admin.request.post(`/api/support/${id}/manage`, { data: { status: "open", assignToMe: true } })).status()).toBe(200);
      await ownerPage.close();
      console.log(`Verified private ${kind} conversation, live reply, refresh, assignment and status.`);
    }

    const id = conversations[0];
    const history = Array.from({ length: 103 }, (_, i) => ({ conversation_id: id, sender_id: users[1], sender_kind: "customer", body: `Earlier message ${i}`, idempotency_key: randomUUID(), created_at: new Date(Date.now() - 3600000 + i * 1000).toISOString() }));
    expect((await db.from("support_messages").insert(history)).error).toBeNull();
    const recent = await (await customer.request.get(`/api/support/${id}`)).json();
    expect(recent.messages).toHaveLength(100);
    const earlierResponse = await customer.request.get(`/api/support/${id}?before=${encodeURIComponent(recent.messages[0].created_at)}`);
    expect(earlierResponse.status()).toBe(200);
    expect((await earlierResponse.json()).messages).toHaveLength(5);
    await page.goto(`/admin/support?conversation=${id}`);
    await page.getByRole("button", { name: "Load earlier messages", exact: true }).click();
    await expect(page.getByRole("log")).toContainText("Earlier message 0");
    const feed = await (await admin.request.get("/api/admin/notifications")).json();
    expect(feed.items.some((item: { href: string }) => item.href.includes(id))).toBe(true);
    expect((await customer.request.get("/api/admin/notifications")).status()).toBe(403);
    expect((await stranger.request.get("/api/admin/notifications")).status()).toBe(401);
    await page.close();
  } finally {
    for (const ctx of contexts) await ctx.close();
    // Exact run-owned fixtures in isolated local Supabase only.
    const messages = await db.from("support_messages").select("id").in("conversation_id", conversations);
    for (const message of messages.data ?? []) await db.from("notifications").delete().eq("event_key", `support:${message.id}`);
    for (const id of conversations) await db.from("staff_alerts").delete().eq("href", `/admin/support?conversation=${id}`);
    await db.from("support_messages").delete().in("conversation_id", conversations);
    await db.from("support_participants").delete().in("conversation_id", conversations);
    await db.from("support_conversations").delete().in("id", conversations);
    await db.from("guest_support_sessions").delete().in("id", guestSessions);
    await db.from("audit_events").delete().in("actor_id", users);
    await db.from("support_presence").delete().in("user_id", users);
    for (const id of users) expect((await db.auth.admin.deleteUser(id)).error).toBeNull();
  }
});

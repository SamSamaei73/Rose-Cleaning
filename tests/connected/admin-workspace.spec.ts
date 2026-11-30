import { test, expect, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
test("admin operations persist: cleaner, request, receipt, messages, notifications and access restrictions", async ({
  browser,
  baseURL,
}) => {
  const origin = baseURL!;
  test.setTimeout(360000);
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const tag = randomUUID().slice(0, 8),
    ids: string[] = [],
    contexts: BrowserContext[] = [];
  let cleanerId = "",
    bookingId = "",
    conversationId = "",
    documentPath = "";
  async function actor(role: "customer" | "admin" | "super_admin") {
    const email = `workspace-${role}-${randomUUID()}@rose.test`,
      password = randomBytes(24).toString("base64url");
    const result = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `Workspace ${tag}`, role: "super_admin" },
    });
    expect(result.error).toBeNull();
    const id = result.data.user!.id;
    ids.push(id);
    if (role !== "customer")
      expect(
        (
          await db
            .from("staff_members")
            .insert({ user_id: id, role, must_change_password: false })
        ).error,
      ).toBeNull();
    const context = await browser.newContext({
      baseURL: origin,
      viewport: { width: 1440, height: 1000 },
      extraHTTPHeaders: {
        origin,
        "x-forwarded-for": `198.18.1.${50 + ids.length}`,
      },
    });
    contexts.push(context);
    const login = await context.request.post("/api/auth", {
      data: {
        action: "login",
        email,
        password,
        next: role === "customer" ? "/dashboard" : "/admin",
      },
      timeout: 90000,
    });
    expect(login.status(), await login.text()).toBe(200);
    return { context, id, email, password };
  }
  try {
    const admin = await actor("admin"),
      superAdmin = await actor("super_admin"),
      customer = await actor("customer"),
      other = await actor("customer");
    const page = await admin.context.newPage();
    page.setDefaultTimeout(15000);
    await page.goto("/admin");
    await expect(page.locator("h1")).toHaveText("Overview");
    await expect(page.locator("footer")).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Staff navigation" })
        .getByRole("link"),
    ).toHaveCount(6);
    await expect(page.locator(".customer-map svg a")).toHaveCount(33);
    await page.screenshot({ path: ".local/admin-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      page.getByRole("navigation", { name: "Staff navigation" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.screenshot({ path: ".local/admin-mobile.png", fullPage: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    console.log("Verified admin shell; checking cleaner editor.");
    await page.goto("/admin/cleaners");
    await expect(
      page.getByRole("button", { name: "Save cleaner", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Add cleaner" }).click();
    await page
      .getByLabel("Name", { exact: true })
      .fill(`Workspace cleaner ${tag}`);
    await page.getByLabel("Customer display name").fill(`Cleaner ${tag}`);
    await page.getByLabel("Contact phone").fill("07700900123");
    await page.getByLabel("Contact email").fill(`cleaner-${tag}@rose.test`);
    await page.getByLabel("Home address").fill("Local test address, London");
    await page
      .getByRole("combobox", { name: "Status", exact: true })
      .selectOption("active");
    await page.getByLabel("Coverage postcode prefixes").fill("SW1");
    await page.getByLabel("Approved for customer selection").check();
    await page.getByLabel("Regular home cleaning", { exact: true }).check();
    for (const day of ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
      await page.getByLabel(day, { exact: true }).check();
    await page
      .getByRole("button", { name: "Save cleaner", exact: true })
      .click();
    await expect(page).toHaveURL(/\/admin\/cleaners\/[a-f0-9-]{36}$/);
    cleanerId = page.url().split("/").at(-1)!;
    await page.reload();
    await expect(page.getByLabel("Contact phone")).toHaveValue("07700900123");
    expect(
      (
        await admin.context.request.post("/api/admin/archive", {
          data: { entity: "cleaners", id: cleanerId },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await admin.context.request.post("/api/admin/roles", {
          data: { userId: customer.id, role: "super_admin", disabled: false },
        })
      ).status(),
    ).toBe(403);
    expect(
      (await customer.context.request.get("/api/admin/notifications")).status(),
    ).toBe(403);
    expect(
      (
        await customer.context.request.post("/api/admin/cleaners", { data: {} })
      ).status(),
    ).toBe(403);
    const blockedPage = await customer.context.newPage();
    await blockedPage.goto("/admin");
    await expect(blockedPage).not.toHaveURL(/\/admin$/);
    await blockedPage.close();
    console.log("Verified cleaner persistence and role restrictions.");
    const onboarding = await customer.context.request.post(
      "/api/account/onboarding",
      {
        data: {
          profile: { full_name: `Workspace ${tag}`, phone: "07700900123" },
          address: {
            label: "Home",
            line1: "10 Local Test Road",
            line2: "",
            city: "London",
            postcode: "SW1A 1AA",
            property_notes: "Test fixture",
            is_default: true,
          },
          next: "/dashboard",
          termsAccepted: true,
          termsVersion: "2026-11-11",
        },
      },
    );
    expect(onboarding.status(), await onboarding.text()).toBe(200);
    const catalogue = await (
      await customer.context.request.get("/api/catalogue")
    ).json();
    let date = new Date(Date.now() + 25 * 86400000);
    while (!catalogue.availability.workingDays.includes(date.getUTCDay()))
      date = new Date(date.getTime() + 86400000);
    const draft = {
      serviceId: "regular",
      propertyType: "flat",
      bedrooms: 1,
      bathrooms: 1,
      postcode: "SW1A 1AA",
      address: "10 Local Test Road\nLondon",
      extras: [],
      date: date.toISOString().slice(0, 10),
      windowId: "morning",
      notes: "Local workspace test",
      pets: "",
      access: "",
      cleanerId,
      frequency: "weekly",
    };
    const estimate = await customer.context.request.post("/api/estimate", {
      data: draft,
    });
    expect(estimate.status()).toBe(200);
    const quote = await estimate.json();
    const submit = await customer.context.request.post("/api/bookings", {
      data: {
        draft,
        quoteToken: quote.quoteToken,
        idempotencyKey: randomUUID(),
        policyVersion: null,
        acknowledged: true,
      },
    });
    expect(submit.status(), await submit.text()).toBe(200);
    bookingId = (await submit.json()).booking.id;
    console.log("Submitted customer request; checking actions.");
    await page.goto(`/admin/bookings?q=${tag}`);
    await page
      .getByRole("button", { name: `Actions for ${bookingId.slice(0, 8)}` })
      .click();
    await page
      .getByRole("button", { name: "Confirm request", exact: true })
      .click();
    await expect(
      page.getByRole("dialog").getByText("Booking confirmed", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close booking actions" }).click();
    await page.goto(`/admin/bookings/${bookingId}`);
    await page
      .getByRole("button", { name: "Start cleaning", exact: true })
      .click();
    await expect(
      page.getByText("Cleaning in progress", { exact: true }).first(),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Mark completed", exact: true })
      .click();
    await expect(
      page.getByText("Completed", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.locator("#payments").getByText("Unpaid", { exact: true }),
    ).toBeVisible();
    expect(
      (
        await db
          .from("payment_records")
          .select("id")
          .eq("booking_id", bookingId)
      ).data,
    ).toHaveLength(0);
    await page.locator(".offline-payment>summary").click();
    await page.getByLabel("Amount received (GBP)").fill("1.25");
    await page.getByLabel("This payment has already been received.").check();
    await page
      .getByRole("button", { name: "Save payment record", exact: true })
      .click();
    await expect(
      page.locator("#payments").getByText("Part paid", { exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.locator("#payments").getByText("Part paid", { exact: true }),
    ).toBeVisible();
    const balances = await db
      .from("booking_balances")
      .select("*")
      .eq("booking_id", bookingId)
      .single();
    expect(balances.data?.received_pence).toBe(125);
    expect(balances.data?.outstanding_pence).toBe(quote.quote.totalPence - 125);
    expect(
      (
        await other.context.request.get(`/api/bookings/${bookingId}/records`)
      ).status(),
    ).toBe(404);
    const customerPage = await customer.context.newPage();
    await customerPage.goto(`/dashboard/bookings/${bookingId}`);
    await expect(
      customerPage.locator("#payments").getByText("Part paid", { exact: true }),
    ).toBeVisible();
    await expect(
      customerPage.getByRole("button", { name: "Save payment record" }),
    ).toHaveCount(0);
    console.log("Verified booking completion and payment balance.");
    const image = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#d7aa97" },
    })
      .png()
      .toBuffer();
    const multipart = {
      cleanerId,
      label: "Local test evidence",
      file: { name: "evidence.png", mimeType: "image/png", buffer: image },
    };
    expect(
      (
        await admin.context.request.post("/api/cleaner-document", { multipart })
      ).status(),
    ).toBe(403);
    const uploaded = await superAdmin.context.request.post(
      "/api/cleaner-document",
      { multipart },
    );
    expect(uploaded.status(), await uploaded.text()).toBe(200);
    const uploadedDocument = await db
      .from("cleaner_documents")
      .select("id,object_path")
      .eq("cleaner_id", cleanerId)
      .single();
    documentPath = uploadedDocument.data!.object_path;
    expect(
      (
        await admin.context.request.get(
          `/api/cleaner-document?id=${uploadedDocument.data!.id}`,
        )
      ).status(),
    ).toBe(403);
    expect(
      (
        await customer.context.request.get(
          `/api/cleaner-document?id=${uploadedDocument.data!.id}`,
        )
      ).status(),
    ).toBe(403);
    expect(
      (
        await superAdmin.context.request.get(
          `/api/cleaner-document?id=${uploadedDocument.data!.id}`,
        )
      ).status(),
    ).toBe(200);
    expect(
      (
        await customer.context.request.get(
          `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/cleaner-private/${documentPath}`,
        )
      ).ok(),
    ).toBe(false);
    conversationId = randomUUID();
    const chat = await customer.context.request.post("/api/support", {
      data: {
        idempotencyKey: conversationId,
        subject: `Workspace question ${tag}`,
        body: "Can you confirm the visit details?",
        bookingId,
        website: "",
      },
    });
    expect(chat.status()).toBe(200);
    const readReceipt = page.waitForResponse(r => r.url().endsWith(`/support/${conversationId}/read`) && r.request().method() === "POST");
    await page.goto(`/admin/support?conversation=${conversationId}`);
    expect((await readReceipt).status()).toBe(200);
    await expect(page.getByRole("log")).toContainText(
      "Can you confirm the visit details?",
    );
    await expect(page.getByLabel("I am available for live support")).toBeVisible();
    const delivery = page.waitForResponse(r => r.url().endsWith(`/support/${conversationId}/message`) && r.request().method() === "POST");
    await page
      .getByLabel("Message", { exact: true })
      .fill("Your visit details are saved with Rose.");
    await page
      .getByRole("button", { name: "Send message", exact: true })
      .click();
    expect((await delivery).status()).toBe(200);
    await expect(page.getByRole("log")).toContainText(
      "Your visit details are saved with Rose.",
    );
    const customerMessages = await customer.context.request.get(
      `/api/support/${conversationId}`,
    );
    expect(
      (await customerMessages.json()).messages.some(
        (m: { body: string }) =>
          m.body === "Your visit details are saved with Rose.",
      ),
    ).toBe(true);
    const feed = await (
      await admin.context.request.get("/api/admin/notifications")
    ).json();
    const alert = feed.items.find((n: { href: string }) =>
      n.href.includes(conversationId),
    );
    expect(alert).toBeTruthy();
    await page.getByRole("button", { name: /^Notifications,/ }).click();
    await expect(
      page.getByRole("dialog", { name: "Notifications" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Mark all read", exact: true })
      .click();
    await expect(
      page
        .getByRole("dialog", { name: "Notifications" })
        .getByText("0 unread", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close notifications" }).click();
    await page.reload();
    expect(
      (
        await (
          await admin.context.request.get("/api/admin/notifications")
        ).json()
      ).unread,
    ).toBe(0);
    expect(
      (
        await other.context.request.get(`/api/support/${conversationId}`)
      ).status(),
    ).toBe(404);
    const publicPage = await browser.newPage();
    await publicPage.goto(origin);
    await expect(publicPage.locator("footer")).toBeVisible();
    await publicPage.close();
  } finally {
    for (const c of contexts) await c.close();
    // Remove only this run's labelled fixtures from isolated local Supabase.
    if (documentPath)
      await db.storage.from("cleaner-private").remove([documentPath]);
    await db.from("staff_alert_reads").delete().in("staff_id", ids);
    await db.from("staff_alerts").delete().in("actor_id", ids);
    if (conversationId) {
      await db
        .from("support_messages")
        .delete()
        .eq("conversation_id", conversationId);
      await db
        .from("support_participants")
        .delete()
        .eq("conversation_id", conversationId);
      await db.from("support_conversations").delete().eq("id", conversationId);
    }
    if (bookingId) {
      for (const table of [
        "payment_records",
        "cleaner_allocations",
        "internal_notes",
        "booking_events",
      ])
        await db.from(table).delete().eq("booking_id", bookingId);
      await db
        .from("notifications")
        .delete()
        .like("event_key", `${bookingId}:%`);
      await db.from("bookings").delete().eq("id", bookingId);
    }
    if (cleanerId) {
      for (const table of [
        "cleaner_documents",
        "cleaner_checks",
        "cleaner_details",
        "cleaner_exceptions",
      ])
        await db.from(table).delete().eq("cleaner_id", cleanerId);
      await db.from("cleaners").delete().eq("id", cleanerId);
    }
    await db.from("audit_events").delete().in("actor_id", ids);
    await db.from("support_presence").delete().in("user_id", ids);
    for (const id of ids) {
      await db.from("addresses").delete().eq("customer_id", id);
      const r = await db.auth.admin.deleteUser(id);
      expect(r.error).toBeNull();
    }
  }
});

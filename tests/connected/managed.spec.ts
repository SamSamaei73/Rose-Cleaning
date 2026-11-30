import { test, expect, request as playwrightRequest } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
const origin = "http://localhost:3000";
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
test("connected customer request, staff fulfilment, private records and human messaging", async ({
  browser,
}) => {
  const handoff = JSON.parse(
    await readFile(".local/staff-credentials-once.json", "utf8"),
  ) as {
    accounts: { email: string; role: string; temporaryPassword: string }[];
  };
  const adminContext = await playwrightRequest.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const superContext = await playwrightRequest.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const guest = await playwrightRequest.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const stranger = await playwrightRequest.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const customerContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { origin },
  });
  const customer = customerContext.request;
  const otherCustomer = await playwrightRequest.newContext({
    baseURL: origin,
    extraHTTPHeaders: { origin },
  });
  const otherEmail = `other-${randomUUID()}@rose.test`,
    otherPassword = randomBytes(24).toString("base64url");
  const other = await db.auth.admin.createUser({
    email: otherEmail,
    password: otherPassword,
    email_confirm: true,
  });
  expect(other.error).toBeNull();
  expect(
    (
      await otherCustomer.post("/api/auth", {
        data: { action: "login", email: otherEmail, password: otherPassword },
      })
    ).status(),
  ).toBe(200);
  const email = `customer-${randomUUID()}@rose.test`;
  const password = randomBytes(24).toString("base64url");
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Local Journey Customer", role: "super_admin" },
  });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;
  let bookingId = "";
  await test.step("staff login, first password change and role restrictions", async () => {
    for (const [role, context] of [
      ["admin", adminContext],
      ["super_admin", superContext],
    ] as const) {
      const account = handoff.accounts.find((a) => a.role === role)!;
      const login = await context.post("/api/auth", {
        data: {
          action: "login",
          email: account.email,
          password: account.temporaryPassword,
          next: "/admin",
        },
      });
      expect(login.status()).toBe(200);
      const loginResult = await login.json();
      if (loginResult.redirect === "/admin/change-password") {
        const denied = await context.post("/api/admin/archive", {
          data: { entity: "services", id: "regular" },
        });
        expect(denied.status()).toBe(403);
        const replacement = randomBytes(24).toString("base64url") + "!b4";
        const reset = await context.post("/api/auth", {
          data: { action: "reset", password: replacement, next: "/admin" },
        });
        expect(reset.status()).toBe(200);
        account.temporaryPassword = replacement;
        await writeFile(
          ".local/staff-credentials-once.json",
          JSON.stringify(handoff, null, 2),
          { mode: 0o600 },
        );
      }
      const page = await context.get("/admin");
      expect(page.status()).toBe(200);
      expect(await page.text()).toContain("Rose operations");
    }
    expect(
      (
        await adminContext.post("/api/admin/archive", {
          data: { entity: "services", id: "regular" },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await adminContext.post("/api/admin/roles", {
          data: { userId, role: "super_admin", disabled: false },
        })
      ).status(),
    ).toBe(403);
    const archived = await db
      .from("services")
      .insert({
        id: `test-${randomUUID().slice(0, 8)}`,
        name: "Local archive fixture",
        description: "Local only",
        kind: "extra",
        duration_minutes: 30,
        team_size: 1,
      })
      .select("id")
      .single();
    expect(archived.error).toBeNull();
    expect(
      (
        await superContext.post("/api/admin/archive", {
          data: { entity: "services", id: archived.data!.id },
        })
      ).status(),
    ).toBe(200);
  });
  await test.step("onboarding, customer isolation and authoritative quote", async () => {
    const login = await customer.post(`${origin}/api/auth`, {
      data: {
        action: "login",
        email,
        password,
        next: "/dashboard/services/regular",
      },
    });
    expect(login.status()).toBe(200);
    expect((await login.json()).redirect).toContain("/complete-profile?next=");
    const denied = await customer.post(`${origin}/api/admin/roles`, {
      data: { userId, role: "super_admin", disabled: false },
    });
    expect(denied.status()).toBe(403);
    const date = new Date(Date.now() + 20 * 86400000)
      .toISOString()
      .slice(0, 10);
    const draft = {
      serviceId: "regular",
      propertyType: "flat",
      bedrooms: 1,
      bathrooms: 1,
      postcode: "SW1A 1AA",
      address: "10 Local Fixture Road\nLondon",
      extras: [],
      date,
      windowId: "morning",
      notes: "Local test only",
      pets: "",
      access: "",
      cleanerId: "60000000-0000-4000-8000-000000000001",
      frequency: "weekly",
    };
    const estimate = await customer.post(`${origin}/api/estimate`, {
      data: draft,
    });
    expect(estimate.status()).toBe(200);
    const quote = await estimate.json();
    const input = {
      draft,
      quoteToken: quote.quoteToken,
      idempotencyKey: randomUUID(),
      policyVersion: null,
      acknowledged: true,
    };
    const incomplete = await customer.post(`${origin}/api/bookings`, {
      data: input,
    });
    expect(incomplete.status()).toBe(409);
    expect((await incomplete.json()).code).toBe("PROFILE_INCOMPLETE");
    const onboarding = await customer.post(`${origin}/api/account/onboarding`, {
      data: {
        profile: { full_name: "Local Journey Customer", phone: "07700900123" },
        address: {
          label: "Home",
          line1: "10 Local Fixture Road",
          line2: "",
          city: "London",
          postcode: "SW1A 1AA",
          property_notes: "Local test only",
          is_default: true,
        },
        next: "/dashboard/services/regular",
        termsAccepted: true,
        termsVersion: "2026-11-11",
      },
    });
    expect(onboarding.status()).toBe(200);
    expect(
      (
        await customer.post(`${origin}/api/bookings`, {
          data: { ...input, totalPence: 1 },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await customer.post(`${origin}/api/estimate`, {
          data: { ...draft, extras: ["invented-free-extra"] },
        })
      ).status(),
    ).not.toBe(200);
    expect(
      (
        await customer.post(`${origin}/api/bookings`, {
          data: { ...input, draft: { ...draft, bedrooms: 2 } },
        })
      ).status(),
    ).toBe(409);
    const saved = await customer.post(`${origin}/api/bookings`, {
      data: input,
    });
    expect(saved.status()).toBe(200);
    const record = (await saved.json()).booking;
    bookingId = record.id;
    expect(record.status).toBe("pending_review");
    const duplicate = await customer.post(`${origin}/api/bookings`, {
      data: input,
    });
    expect((await duplicate.json()).booking.id).toBe(bookingId);
    const allocations = await db
      .from("cleaner_allocations")
      .select("id")
      .eq("booking_id", bookingId);
    expect(allocations.data).toHaveLength(0);
    expect(
      (
        await stranger.get(`${origin}/api/bookings/${bookingId}/records`)
      ).status(),
    ).toBe(401);
    expect(
      (await otherCustomer.get(`/api/bookings/${bookingId}/records`)).status(),
    ).toBe(404);
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { auth: { persistSession: false } },
    );
    await anon.auth.signInWithPassword({ email, password });
    const elevated = await anon
      .from("staff_members")
      .insert({ user_id: userId, role: "super_admin" });
    expect(elevated.error).not.toBeNull();
  });
  await test.step("mobile services and persistent booking detail", async () => {
    const page = await customerContext.newPage();
    await page.goto(`${origin}/dashboard/services`);
    await expect(
      page.getByRole("heading", { name: "Choose your clean" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Cleaning services" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next services" }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
    await page.goto(`${origin}/dashboard/bookings/${bookingId}`);
    await expect(
      page.getByText("Awaiting Rose review", { exact: true }).first(),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Local test only", { exact: true }).first(),
    ).toBeVisible();
    await page.close();
  });
  await test.step("real guest and customer messages, isolation and realtime", async () => {
    const guestKey = randomUUID();
    const created = await guest.post("/api/support", {
      data: {
        idempotencyKey: guestKey,
        subject: "Local guest support",
        body: "Please help with a cleaning question.",
        replyEmail: "guest@rose.test",
        website: "",
      },
    });
    expect(created.status()).toBe(200);
    expect(
      (
        await stranger.post("/api/support", {
          data: {
            idempotencyKey: randomUUID(),
            subject: "Other local guest",
            body: "My own separate conversation.",
            website: "",
          },
        })
      ).status(),
    ).toBe(200);
    expect((await stranger.get(`/api/support/${guestKey}`)).status()).toBe(404);
    expect(
      (
        await stranger.post(`/api/support/${guestKey}/message`, {
          data: { body: "unauthorised", idempotencyKey: randomUUID() },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await adminContext.post(`/api/support/${guestKey}/message`, {
          data: {
            body: "A human Rose team member is replying.",
            idempotencyKey: randomUUID(),
          },
        })
      ).status(),
    ).toBe(200);
    const history = await guest.get(`/api/support/${guestKey}`);
    expect((await history.json()).messages).toHaveLength(2);
    const key = randomUUID();
    expect(
      (
        await customer.post(`${origin}/api/support`, {
          data: {
            idempotencyKey: key,
            subject: "My booking",
            body: "Can you confirm the requested time?",
            bookingId,
            website: "",
          },
        })
      ).status(),
    ).toBe(200);
    const subscriber = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { persistSession: false } },
    );
    const channel = subscriber.channel(`support:${key}`, {
      config: { private: true },
    });
    let broadcast = false;
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error("Realtime subscription timed out")),
        10000,
      );
      channel
        .on("broadcast", { event: "message" }, () => {
          broadcast = true;
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            clearTimeout(timeout);
            resolve();
          }
        });
    });
    expect(
      (
        await adminContext.post(`/api/support/${key}/message`, {
          data: {
            body: "Rose will review your request shortly.",
            idempotencyKey: randomUUID(),
          },
        })
      ).status(),
    ).toBe(200);
    await expect.poll(() => broadcast, { timeout: 10000 }).toBe(true);
    await subscriber.removeChannel(channel);
    expect(
      (await (await customer.get(`${origin}/api/support/${key}`)).json())
        .messages,
    ).toHaveLength(2);
  });
  await test.step("staff confirmation, actual progress, feedback and private image", async () => {
    expect(
      (
        await customer.post(`${origin}/api/bookings/${bookingId}/action`, {
          data: { action: "confirm", revision: 1 },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await adminContext.post(`/api/bookings/${bookingId}/action`, {
          data: { action: "complete", revision: 1 },
        })
      ).status(),
    ).toBe(409);
    let b = (
      await (
        await adminContext.post(`/api/bookings/${bookingId}/action`, {
          data: { action: "confirm", revision: 1 },
        })
      ).json()
    ).booking;
    expect(b.status).toBe("confirmed");
    b = (
      await (
        await adminContext.post(`/api/bookings/${bookingId}/action`, {
          data: { action: "start", revision: b.revision },
        })
      ).json()
    ).booking;
    expect(b.status).toBe("in_progress");
    b = (
      await (
        await adminContext.post(`/api/bookings/${bookingId}/action`, {
          data: { action: "complete", revision: b.revision },
        })
      ).json()
    ).booking;
    expect(b.status).toBe("completed");
    expect(b.actual_started_at).toBeTruthy();
    expect(b.actual_completed_at).toBeTruthy();
    expect(b.scheduled_start).toBeTruthy();
    expect(
      (
        await customer.post(`${origin}/api/bookings/${bookingId}/feedback`, {
          data: { rating: 4, comment: "Private local test feedback." },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await customer.post(`${origin}/api/bookings/${bookingId}/complaint`, {
          data: {
            body: "Please review this local test issue.",
            idempotencyKey: randomUUID(),
          },
        })
      ).status(),
    ).toBe(200);
    const png = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#b98776" },
    })
      .png()
      .toBuffer();
    const upload = await customer.post(`${origin}/api/private-image`, {
      multipart: {
        bookingId,
        image: { name: "private.png", mimeType: "image/png", buffer: png },
      },
    });
    expect(upload.status()).toBe(200);
    const imageId = (await upload.json()).id;
    expect(
      (
        await customer.get(`${origin}/api/private-image?id=${imageId}`)
      ).status(),
    ).toBe(200);
    expect(
      (await stranger.get(`/api/private-image?id=${imageId}`)).status(),
    ).toBe(401);
    expect(
      (await otherCustomer.get(`/api/private-image?id=${imageId}`)).status(),
    ).toBe(404);
    const row = await db
      .from("private_attachments")
      .select("object_path")
      .eq("id", imageId)
      .single();
    const publicImage = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/booking-private/${row.data!.object_path}`,
    );
    expect(publicImage.ok).toBe(false);
    const invalid = await customer.post(`${origin}/api/private-image`, {
      multipart: {
        bookingId,
        image: {
          name: "fake.png",
          mimeType: "image/png",
          buffer: Buffer.from("not an image"),
        },
      },
    });
    expect(invalid.status()).toBe(400);
    const records = await (
      await customer.get(`${origin}/api/bookings/${bookingId}/records`)
    ).json();
    expect(
      (
        await adminContext.post(
          `/api/bookings/${bookingId}/complaint-response`,
          {
            data: {
              complaintId: records.complaints[0].id,
              body: "We have reviewed this local test issue.",
              status: "resolved",
            },
          },
        )
      ).status(),
    ).toBe(200);
    const exported = await customer.get(`${origin}/api/account/export`);
    expect(exported.status()).toBe(200);
    expect(
      (await exported.json()).bookings.some(
        (item: { id: string }) => item.id === bookingId,
      ),
    ).toBe(true);
  });
  await test.step("super-admin staff role management", async () => {
    const response = await superContext.post("/api/admin/roles", {
      data: { userId: other.data.user!.id, role: "admin", disabled: false },
    });
    expect(response.status()).toBe(200);
    const role = await db
      .from("staff_members")
      .select("role,must_change_password")
      .eq("user_id", other.data.user!.id)
      .single();
    expect(role.data?.role).toBe("admin");
    expect(role.data?.must_change_password).toBe(true);
    expect(
      (
        await superContext.post("/api/admin/roles", {
          data: { userId: other.data.user!.id, role: "admin", disabled: true },
        })
      ).status(),
    ).toBe(200);
  });
  // The handed-off local accounts still require the owner's own password at first use.
  const staff = await db
    .from("profiles")
    .select("id")
    .in(
      "email",
      handoff.accounts.map((a) => a.email),
    );
  if (staff.data)
    await db
      .from("staff_members")
      .update({ must_change_password: true })
      .in(
        "user_id",
        staff.data.map((s) => s.id),
      );
  await Promise.all([
    customerContext.close(),
    adminContext.dispose(),
    superContext.dispose(),
    guest.dispose(),
    stranger.dispose(),
    otherCustomer.dispose(),
  ]);
});

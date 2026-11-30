import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { getSession, requireSession } from "./auth";
import { supabaseAdmin } from "./supabase";
import { digest } from "./signing";
import { AppError, dbError, rateLimit } from "./http";
import { isDemo, siteUrl } from "./config";
import { dispatchNotifications } from "./email";

export type SupportConversation = {
  id: string;
  customer_id: string | null;
  guest_session_id: string | null;
  subject: string;
  status: string;
  assigned_to: string | null;
  reply_email: string | null;
  customer_read_at: string;
  staff_read_at: string;
  updated_at: string;
  booking_id: string | null;
  unread?: number;
};
export type SupportMessage = {
  id: string;
  sender_kind: "guest" | "customer" | "staff";
  body: string;
  created_at: string;
};
async function identity(create = false) {
  if (isDemo())
    throw new AppError(
      "Persistent support is available in the connected application.",
      503,
    );
  const session = await getSession();
  if (session?.mustChangePassword) throw new Error("PASSWORD_CHANGE_REQUIRED");
  const jar = await cookies();
  const current = jar.get("rose_support")?.value;
  let tokenHash =
    current && /^[a-f0-9]{64}$/.test(current) ? digest(current) : null;
  const db = supabaseAdmin();
  let guest: { id: string } | null = null;
  if (!session && tokenHash) {
    const result = await db
      .from("guest_support_sessions")
      .select("id")
      .eq("token_hash", tokenHash)
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    dbError(result.error);
    guest = result.data;
  }
  if (!session && !guest && create) {
    const token = randomBytes(32).toString("hex");
    tokenHash = digest(token);
    const result = await db
      .from("guest_support_sessions")
      .insert({
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
      })
      .select("id")
      .single();
    dbError(result.error);
    guest = result.data;
    jar.set("rose_support", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: siteUrl().startsWith("https:"),
      path: "/",
      maxAge: 30 * 86400,
    });
  }
  return {
    session,
    guest,
    tokenHash,
    staff: Boolean(session && session.role !== "customer"),
  };
}
export async function authorisedConversation(id: string) {
  z.uuid().parse(id);
  const who = await identity();
  const { data, error } = await supabaseAdmin()
    .from("support_conversations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  dbError(error);
  if (
    !data ||
    (!who.staff &&
      !(who.session && data.customer_id === who.session.user.id) &&
      !(who.guest && data.guest_session_id === who.guest.id))
  )
    throw new Error("NOT_FOUND");
  return { conversation: data as SupportConversation, ...who };
}
export async function supportGet(request: Request, path: string) {
  const db = supabaseAdmin();
  const url = new URL(request.url);
  if (path === "support") {
    const who = await identity();
    const page = Math.max(
      0,
      Math.min(10000, Number(url.searchParams.get("page")) || 0),
    );
    const presence = await db
      .from("support_presence")
      .select("user_id", { count: "exact", head: true })
      .gt("expires_at", new Date().toISOString());
    dbError(presence.error);
    if (!who.session && !who.guest)
      return {
        conversations: [],
        online: Boolean(presence.count),
        staff: false,
      };
    let query = db
      .from("support_conversations")
      .select("*")
      .order("updated_at", { ascending: false })
      .range(page * 20, page * 20 + 19);
    if (!who.staff)
      query = who.session
        ? query.eq("customer_id", who.session.user.id)
        : query.eq("guest_session_id", who.guest!.id);
    const result = await query;
    dbError(result.error);
    const conversations = await Promise.all(
      (result.data ?? []).map(async (c) => {
        // A sender's own messages are already known; only the other side is unread.
        const other = who.staff
          ? await db
              .from("support_messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", c.id)
              .neq("sender_kind", "staff")
              .gt("created_at", c.staff_read_at)
          : await db
              .from("support_messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", c.id)
              .eq("sender_kind", "staff")
              .gt("created_at", c.customer_read_at);
        dbError(other.error);
        return { ...c, unread: other.count ?? 0 };
      }),
    );
    return {
      conversations,
      online: Boolean(presence.count),
      staff: who.staff,
      signedIn: Boolean(who.session),
    };
  }
  const id = path.split("/")[1];
  const who = await authorisedConversation(id);
  let query = db
    .from("support_messages")
    .select("id,sender_kind,body,created_at")
    .eq("conversation_id", id)
    .order("created_at", { ascending: false })
    .limit(100);
  const before = url.searchParams.get("before");
  if (before)
    query = query.lt("created_at", z.iso.datetime({ offset: true }).parse(before));
  const result = await query;
  dbError(result.error);
  return {
    conversation: who.conversation,
    messages: result.data?.toReversed() ?? [],
  };
}
export async function supportPost(
  request: Request,
  path: string,
  body: unknown,
) {
  const db = supabaseAdmin();
  if (path === "support/presence") {
    const session = await requireSession(true);
    const { available } = z
      .object({ available: z.boolean() })
      .strict()
      .parse(body);
    const { error } = await db.from("support_presence").upsert({
      user_id: session.user.id,
      expires_at: new Date(Date.now() + (available ? 75000 : -1)).toISOString(),
    });
    dbError(error);
    return {
      message: available ? "Support availability updated." : "You are offline.",
    };
  }
  if (path === "support") {
    await rateLimit(request, "support-create", 10, 3600);
    const input = z
      .object({
        idempotencyKey: z.uuid(),
        subject: z.string().trim().min(1).max(150),
        body: z.string().trim().min(1).max(3000),
        replyEmail: z.union([z.email().max(254), z.literal("")]).optional(),
        bookingId: z.uuid().optional(),
        website: z.literal("").default(""),
      })
      .strict()
      .parse(body);
    const who = await identity(true);
    if (input.bookingId) {
      const result = await db
        .from("bookings")
        .select("id")
        .eq("id", input.bookingId)
        .eq(
          "customer_id",
          who.session?.user.id ?? "00000000-0000-0000-0000-000000000000",
        )
        .maybeSingle();
      dbError(result.error);
      if (!result.data) throw new Error("NOT_FOUND");
    }
    const result = await db
      .from("support_conversations")
      .insert({
        id: input.idempotencyKey,
        customer_id: who.session?.user.id ?? null,
        guest_session_id: who.session ? null : who.guest!.id,
        booking_id: input.bookingId ?? null,
        subject: input.subject,
        reply_email: who.session?.user.email ?? (input.replyEmail || null),
      })
      .select("id")
      .single();
    if (result.error?.code !== "23505") dbError(result.error);
    await authorisedConversation(input.idempotencyKey);
    if (!result.error) {
      const p = await db.from("support_participants").insert({
        conversation_id: input.idempotencyKey,
        user_id: who.session?.user.id ?? null,
        guest_session_id: who.session ? null : who.guest!.id,
      });
      dbError(p.error);
    }
    const message = await db.rpc("send_support_message", {
      p_actor: who.session?.user.id ?? null,
      p_guest_hash: who.tokenHash,
      p_conversation: input.idempotencyKey,
      p_key: input.idempotencyKey,
      p_body: input.body,
    });
    dbError(message.error);
    return { id: input.idempotencyKey };
  }
  const [, id, action] = path.split("/");
  const who = await authorisedConversation(id);
  await rateLimit(
    request,
    `support:${who.session?.user.id ?? who.guest?.id}`,
    40,
    60,
  );
  if (action === "message") {
    const input = z
      .object({
        body: z.string().trim().min(1).max(3000),
        idempotencyKey: z.uuid(),
      })
      .strict()
      .parse(body);
    const result = await db.rpc("send_support_message", {
      p_actor: who.session?.user.id ?? null,
      p_guest_hash: who.tokenHash,
      p_conversation: id,
      p_key: input.idempotencyKey,
      p_body: input.body,
    });
    dbError(result.error);
    await dispatchNotifications().catch(() => {});
    return { message: result.data };
  }
  if (action === "read") {
    const { at } = z.object({ at: z.iso.datetime({ offset: true }) }).strict().parse(body);
    const field = who.staff ? "staff_read_at" : "customer_read_at";
    // Postgres returns offsets and microseconds. Preserve that precision so the
    // newest message is read, while comparing instants rather than text formats.
    const safeAt =
      Date.parse(at) > Date.now() ? new Date().toISOString() : at;
    const result = await db
      .from("support_conversations")
      .update({ [field]: safeAt })
      .eq("id", id)
      .lt(field, safeAt);
    dbError(result.error);
    return { message: "Read." };
  }
  if (action === "manage") {
    if (!who.staff) throw new Error("FORBIDDEN");
    const input = z
      .object({ status: z.enum(["open", "closed"]), assignToMe: z.boolean() })
      .strict()
      .parse(body);
    const result = await db
      .from("support_conversations")
      .update({
        status: input.status,
        assigned_to: input.assignToMe ? who.session!.user.id : null,
      })
      .eq("id", id);
    dbError(result.error);
    const audit = await db.from("audit_events").insert({
      actor_id: who.session!.user.id,
      action: `support ${input.status}`,
      entity: "support_conversations",
      entity_id: id,
    });
    dbError(audit.error);
    return { message: "Conversation updated." };
  }
  throw new Error("NOT_FOUND");
}

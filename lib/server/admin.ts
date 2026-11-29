import "server-only";
import { z } from "zod";
import { requireSession } from "./auth";
import { supabaseAdmin } from "./supabase";
import { dbError } from "./http";
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const cleanerSchema = z
  .object({
    id: z.uuid().optional(),
    status: z.enum(["active", "onboarding", "inactive"]).optional(),
    phone: z.string().trim().max(30).default(""),
    email: z.union([z.email(), z.literal("")]).default(""),
    address: z.string().trim().max(1000).default(""),
    operational_notes: z.string().trim().max(3000).default(""),
    employment_arrangement: z
      .enum(["unconfirmed", "employee", "self_employed", "agency"])
      .default("unconfirmed"),
    name: z.string().trim().min(2).max(100),
    display_name: z.string().trim().min(2).max(80),
    active: z.boolean(),
    public_visible: z.boolean(),
    photo_path: z
      .string()
      .regex(/^\/images\/[a-zA-Z0-9/_-]+\.(webp|png|jpg|jpeg)$/)
      .nullable()
      .default(null),
    service_ids: z.array(z.string().regex(/^[a-z0-9-]+$/)).max(30),
    postcode_prefixes: z
      .array(
        z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z]{1,2}[0-9A-Z]{0,3}$/),
      )
      .max(100),
    working_hours: z.record(
      z.string().regex(/^[0-6]$/),
      z
        .array(
          z.object({ start: time, end: time }).refine((v) => v.end > v.start),
        )
        .max(3),
    ),
    buffer_minutes: z.number().int().min(0).max(180),
  })
  .strict();
export async function adminPost(path: string, body: unknown) {
  const session = await requireSession(true);
  const db = supabaseAdmin();
  if (path === "admin/notifications/read") {
    const value = z
      .union([
        z.object({ id: z.uuid() }).strict(),
        z.object({ before: z.iso.datetime({ offset: true }) }).strict(),
      ])
      .parse(body);
    const result = await db.rpc("read_staff_alerts", {
      p_actor: session.user.id,
      p_id: "id" in value ? value.id : null,
      p_before: "before" in value ? value.before : null,
    });
    dbError(result.error);
    return { message: "Read state saved." };
  }
  if (path === "admin/offline-payment") {
    const value = z
      .object({
        booking_id: z.uuid(),
        idempotency_key: z.uuid(),
        amount_pence: z.number().int().min(1).max(10000000),
        received_at: z.iso.datetime({ offset: true }),
        method: z.enum([
          "cash",
          "bank_transfer",
          "cheque",
          "external_card",
          "other",
        ]),
        reference: z.string().trim().max(150),
        note: z.string().trim().max(1000),
      })
      .strict()
      .parse(body);
    const result = await db.rpc("record_offline_payment", {
      p_actor: session.user.id,
      p_value: value,
    });
    dbError(result.error);
    return {
      message: "Offline payment recorded. No charge was made.",
      id: result.data,
    };
  }
  if (path === "admin/cleaners") {
    const value = cleanerSchema.parse(body);
    const { data, error } = await db.rpc("save_cleaner", {
      p_actor: session.user.id,
      p_value: value,
    });
    dbError(error);
    return { message: "Cleaner details saved.", id: data };
  }
  if (path === "admin/cleaner-exception") {
    const value = z
      .object({
        cleanerId: z.uuid(),
        startsAt: z.iso.datetime({ offset: true }),
        endsAt: z.iso.datetime({ offset: true }),
        reason: z.string().trim().max(300),
      })
      .strict()
      .refine((v) => Date.parse(v.endsAt) > Date.parse(v.startsAt))
      .parse(body);
    const { error } = await db.rpc("save_cleaner_exception", {
      p_actor: session.user.id,
      p_cleaner: value.cleanerId,
      p_start: value.startsAt,
      p_end: value.endsAt,
      p_reason: value.reason,
    });
    dbError(error);
    return { message: "Unavailable period saved." };
  }
  if (path === "admin/cleaner-check") {
    if (session.role !== "super_admin") throw new Error("FORBIDDEN");
    const value = z
      .object({
        cleaner_id: z.uuid(),
        kind: z.string().trim().min(3).max(150),
        outcome: z.enum(["recorded", "follow_up_required", "not_applicable"]),
        checked_on: z.iso.date(),
        follow_up_on: z.union([z.iso.date(), z.literal("")]),
        note: z.string().trim().min(5).max(2000),
      })
      .strict()
      .parse(body);
    const result = await db.rpc("record_cleaner_check", {
      p_actor: session.user.id,
      p_value: value,
    });
    dbError(result.error);
    return {
      message:
        "Check recorded. This is an internal record, not a legal certification.",
    };
  }
  if (path === "admin/archive") {
    if (session.role !== "super_admin") throw new Error("FORBIDDEN");
    const value = z
      .object({
        entity: z.enum(["cleaners", "services", "bookings"]),
        id: z.string().min(1).max(80),
      })
      .strict()
      .parse(body);
    const { error } = await db.rpc("archive_record", {
      p_actor: session.user.id,
      p_entity: value.entity,
      p_id: value.id,
    });
    dbError(error);
    return { message: "Record archived. Linked history is preserved." };
  }
  if (path === "admin/roles") {
    if (session.role !== "super_admin") throw new Error("FORBIDDEN");
    const value = z
      .object({
        userId: z.uuid(),
        role: z.enum(["admin", "super_admin"]),
        disabled: z.boolean(),
      })
      .strict()
      .parse(body);
    const { error } = await db.rpc("manage_staff_role", {
      p_actor: session.user.id,
      p_target: value.userId,
      p_role: value.role,
      p_disabled: value.disabled,
    });
    dbError(error);
    return { message: "Staff access updated." };
  }
  throw new Error("NOT_FOUND");
}

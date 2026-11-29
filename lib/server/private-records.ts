import "server-only";
import { z } from "zod";
import { requireSession } from "./auth";
import { getBooking } from "./repository";
import { supabaseAdmin } from "./supabase";
import { AppError, dbError, rateLimit } from "./http";
import { isDemo } from "./config";
export async function bookingRecords(id: string) {
  z.uuid().parse(id);
  const session = await requireSession();
  await getBooking(id, session);
  if (isDemo())
    return {
      feedback: [],
      complaints: [],
      responses: [],
      attachments: [],
      payments: [],
      access: null,
    };
  const db = supabaseAdmin();
  const [feedback, complaints, attachments, payments, access] =
    await Promise.all([
      db.from("booking_feedback").select("*").eq("booking_id", id),
      db
        .from("complaints")
        .select("*")
        .eq("booking_id", id)
        .order("created_at"),
      db
        .from("private_attachments")
        .select("id,mime_type,created_at")
        .eq("booking_id", id),
      db.from("payment_records").select("*").eq("booking_id", id),
      db
        .from("property_access")
        .select("instructions")
        .eq("booking_id", id)
        .maybeSingle(),
    ]);
  [feedback, complaints, attachments, payments, access].forEach((r) =>
    dbError(r.error),
  );
  const responses = complaints.data?.length
    ? await db
        .from("complaint_responses")
        .select("*")
        .in(
          "complaint_id",
          complaints.data.map((c) => c.id),
        )
        .order("created_at")
    : { data: [], error: null };
  dbError(responses.error);
  return {
    feedback: feedback.data,
    complaints: complaints.data,
    responses: responses.data,
    attachments: attachments.data,
    payments: payments.data,
    access: access.data,
  };
}
export async function saveBookingRecord(
  request: Request,
  path: string,
  body: unknown,
) {
  const [, rawId, action] = path.split("/");
  const id = z.uuid().parse(rawId);
  const session = await requireSession();
  const { booking } = await getBooking(id, session);
  if (isDemo())
    throw new AppError("Private records require a connected account.");
  const db = supabaseAdmin();
  await rateLimit(request, `booking-record:${session.user.id}`, 30);
  if (action === "feedback") {
    if (
      booking.customer_id !== session.user.id ||
      booking.status !== "completed"
    )
      throw new Error("FORBIDDEN");
    const value = z
      .object({
        rating: z.number().int().min(1).max(5),
        comment: z.string().trim().max(3000),
      })
      .strict()
      .parse(body);
    const { error } = await db
      .from("booking_feedback")
      .insert({ ...value, booking_id: id, customer_id: session.user.id });
    if (error?.code === "23505")
      throw new AppError(
        "Your feedback is already recorded. Contact Rose if you need to add anything.",
        409,
      );
    dbError(error);
    return { message: "Thank you. Your feedback is private to you and Rose." };
  }
  if (action === "complaint") {
    if (booking.customer_id !== session.user.id) throw new Error("FORBIDDEN");
    const value = z
      .object({
        body: z.string().trim().min(5).max(3000),
        idempotencyKey: z.uuid(),
      })
      .strict()
      .parse(body);
    const { error } = await db.from("complaints").insert({
      id: value.idempotencyKey,
      body: value.body,
      booking_id: id,
      customer_id: session.user.id,
    });
    if (error?.code === "23505") {
      const previous = await db
        .from("complaints")
        .select("id,body")
        .eq("id", value.idempotencyKey)
        .eq("customer_id", session.user.id)
        .eq("booking_id", id)
        .maybeSingle();
      dbError(previous.error);
      if (!previous.data || previous.data.body !== value.body)
        throw new Error("IDEMPOTENCY_CONFLICT");
    } else dbError(error);
    return { message: "Your issue has been recorded for Rose to review." };
  }
  if (action === "complaint-response") {
    if (session.role === "customer") throw new Error("FORBIDDEN");
    const value = z
      .object({
        complaintId: z.uuid(),
        body: z.string().trim().min(1).max(3000),
        status: z.enum(["open", "in_review", "resolved"]),
      })
      .strict()
      .parse(body);
    const { error } = await db.rpc("respond_complaint", {
      p_actor: session.user.id,
      p_booking: id,
      p_id: value.complaintId,
      p_body: value.body,
      p_status: value.status,
    });
    dbError(error);
    return { message: "Response recorded." };
  }
  if (action === "access") {
    if (booking.customer_id !== session.user.id) throw new Error("FORBIDDEN");
    const value = z
      .object({ instructions: z.string().trim().max(1000) })
      .strict()
      .parse(body);
    const { error } = await db.from("property_access").upsert({
      booking_id: id,
      customer_id: session.user.id,
      instructions: value.instructions,
      updated_at: new Date().toISOString(),
    });
    dbError(error);
    return {
      message: "Protected instructions saved for authorised Rose staff.",
    };
  }
  throw new Error("NOT_FOUND");
}

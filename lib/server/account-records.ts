import "server-only";
import { isDemo } from "./config";
import { supabaseAdmin } from "./supabase";
import { dbError } from "./http";
import type { Session } from "../types";
export async function unreadSupport(session: Session, staff = false) {
  if (isDemo()) return 0;
  const { data, error } = await supabaseAdmin().rpc("unread_support_count", {
    p_actor: session.user.id,
    p_staff: staff,
  });
  dbError(error);
  return Number(data || 0);
}
export async function exportPrivateRecords(session: Session) {
  if (isDemo()) return {};
  const db = supabaseAdmin();
  const id = session.user.id;
  const [
    feedback,
    complaints,
    attachments,
    payments,
    access,
    conversations,
    reliability,
  ] = await Promise.all([
    db.from("booking_feedback").select("*").eq("customer_id", id),
    db.from("complaints").select("*").eq("customer_id", id),
    db
      .from("private_attachments")
      .select("id,booking_id,mime_type,size_bytes,created_at")
      .eq("customer_id", id),
    db.from("payment_records").select("*").eq("customer_id", id),
    db
      .from("property_access")
      .select("booking_id,instructions,updated_at")
      .eq("customer_id", id),
    db
      .from("support_conversations")
      .select("id,subject,status,booking_id,created_at,updated_at")
      .eq("customer_id", id),
    db
      .from("reliability_events")
      .select("description,created_at")
      .eq("customer_id", id),
  ]);
  [
    feedback,
    complaints,
    attachments,
    payments,
    access,
    conversations,
    reliability,
  ].forEach((r) => dbError(r.error));
  const [responses, messages] = await Promise.all([
    complaints.data?.length
      ? db
          .from("complaint_responses")
          .select("complaint_id,body,created_at")
          .in(
            "complaint_id",
            complaints.data.map((c) => c.id),
          )
      : Promise.resolve({ data: [], error: null }),
    conversations.data?.length
      ? db
          .from("support_messages")
          .select("conversation_id,sender_kind,body,created_at")
          .in(
            "conversation_id",
            conversations.data.map((c) => c.id),
          )
      : Promise.resolve({ data: [], error: null }),
  ]);
  dbError(responses.error);
  dbError(messages.error);
  return {
    feedback: feedback.data,
    complaints: complaints.data,
    complaintResponses: responses.data,
    attachments: attachments.data,
    payments: payments.data,
    protectedAccess: access.data,
    conversations: conversations.data,
    messages: messages.data,
    reliability: { configured: false, events: reliability.data },
  };
}

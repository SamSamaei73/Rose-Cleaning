import "server-only";
import { requireSession } from "./auth";
import { supabaseAdmin } from "./supabase";
import { dbError } from "./http";
export async function staffNotifications(page = 0) {
  const session = await requireSession(true);
  const result = await supabaseAdmin().rpc("staff_alert_feed", {
    p_actor: session.user.id,
    p_page: Math.max(0, Math.min(10000, Math.floor(page) || 0)),
  });
  dbError(result.error);
  const messages = await supabaseAdmin().rpc("unread_support_count", {
    p_actor: session.user.id,
    p_staff: true,
  });
  dbError(messages.error);
  return { ...result.data, messageUnread: Number(messages.data || 0) };
}

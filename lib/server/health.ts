import "server-only";
import { isConfigured, isDemo } from "./config";
import { supabaseAdmin } from "./supabase";

// These two public identifiers are fixed at build time by next.config.ts.
export function releaseIdentity() {
  return {
    revision: process.env.ROSE_RELEASE_SHA || "development",
    release: process.env.ROSE_RELEASE_ID || "development",
  };
}

export async function productionReady(): Promise<boolean> {
  if (isDemo() || !isConfigured()) return false;
  try {
    // Block release activation against an older database without reading records.
    const requiredSchema = [
      ["notifications", "id,submission_id,reply_to,accepted_at"],
      ["staff_members", "user_id,role,must_change_password,disabled_at"],
      ["cleaner_details", "cleaner_id"],
      ["booking_balances", "booking_id,outstanding_pence"],
      ["support_messages", "id"],
      ["staff_alert_reads", "alert_id,staff_id,read_at"],
      ["terms_versions", "version,content_sha256,is_current"],
      ["terms_acceptances", "user_id,terms_version,accepted_at,flow"],
    ];
    const client = supabaseAdmin();
    const checks = await Promise.all(requiredSchema.map(([table, columns]) =>
      client.from(table).select(columns).limit(0)
        .abortSignal(AbortSignal.timeout(4000)),
    ));
    return checks.every(({ error }) => !error);
  } catch {
    return false;
  }
}

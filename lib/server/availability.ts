import "server-only";
import type { BookingDraft, Quote } from "../types";
import { supabaseAdmin } from "./supabase";
import { dbError } from "./http";

export type CleanerChoice = {
  id: string;
  display_name: string;
  photo_path: string | null;
};
export async function publicCleaners(
  serviceId: string,
): Promise<CleanerChoice[]> {
  const { data, error } = await supabaseAdmin()
    .from("cleaners")
    .select("id,display_name,photo_path")
    .eq("active", true)
    .eq("public_visible", true)
    .is("archived_at", null)
    .contains("service_ids", [serviceId])
    .order("display_name");
  dbError(error);
  return data ?? [];
}
export async function cleanerAvailability(
  draft: BookingDraft,
  quote: Quote,
  exclude?: string,
) {
  const { data, error } = await supabaseAdmin().rpc("check_availability", {
    p_draft: draft,
    p_quote: quote,
    p_exclude: exclude ?? null,
  });
  dbError(error);
  return data as {
    available: boolean;
    reason: string | null;
    cleanerIds: string[];
  };
}

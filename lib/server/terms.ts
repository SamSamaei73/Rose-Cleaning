import "server-only";
import { currentTerms } from "../legal/terms";
import { dbError } from "./http";
import { supabaseAdmin } from "./supabase";

export type TermsFlow = "email_signup" | "google_signup" | "onboarding";

/**
 * Records a real acceptance event. The database resolves the current version
 * and its content hash and generates the timestamp, so nothing about the
 * evidence is trusted from the browser.
 */
export async function recordTermsAcceptance(
  userId: string,
  version: string,
  flow: TermsFlow,
) {
  if (version !== currentTerms.version) throw new Error("TERMS_VERSION_STALE");
  const { data, error } = await supabaseAdmin().rpc("record_terms_acceptance", {
    p_actor: userId,
    p_version: version,
    p_flow: flow,
  });
  dbError(error);
  return data as string;
}

export async function hasAcceptedTerms(userId: string) {
  const { data, error } = await supabaseAdmin().rpc("has_accepted_terms", {
    p_actor: userId,
  });
  dbError(error);
  return data === true;
}

/** Shared server check for every flow that collects acceptance. */
export function requireTermsInput(input: {
  termsAccepted?: boolean;
  termsVersion?: string;
}) {
  if (input.termsAccepted !== true) throw new Error("TERMS_REQUIRED");
  if (input.termsVersion !== currentTerms.version)
    throw new Error("TERMS_VERSION_STALE");
  return input.termsVersion;
}

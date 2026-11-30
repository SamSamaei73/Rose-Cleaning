import { createHash } from "node:crypto";
import type { TermsDocument } from "./types";
import { terms20261111 } from "./terms-2026-11-11";

/** Every published version, kept so historical acceptances stay meaningful. */
export const termsVersions: Record<string, TermsDocument> = {
  [terms20261111.version]: terms20261111,
};

/** The version new registrations must accept. */
export const currentTerms = terms20261111;

/** Immutable content reference stored alongside each acceptance. */
export function termsHash(document: TermsDocument) {
  return createHash("sha256").update(JSON.stringify(document)).digest("hex");
}

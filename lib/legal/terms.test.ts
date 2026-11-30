import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { currentTerms, termsHash, termsVersions } from "./terms";
import { requireTermsInput } from "../server/terms";

const migration = readFileSync(
  "supabase/migrations/0019_terms_acceptance.sql",
  "utf8",
);

describe("published Terms and Conditions", () => {
  test("contains all 25 owner-supplied sections in order", () => {
    expect(currentTerms.sections).toHaveLength(25);
    expect(currentTerms.sections[0].title).toBe("About Rose Cleaning");
    expect(currentTerms.sections[2].title).toBe("Prices and Quotations");
    expect(currentTerms.sections[21].title).toBe("Changes to These Terms");
    expect(currentTerms.sections[24].title).toBe("Contact Us");
  });
  test("keeps effective, publication and version identity distinct", () => {
    expect(currentTerms.effectiveDate).toBe("2026-11-11");
    expect(currentTerms.version).toBe("2026-11-11");
    expect(currentTerms.lastUpdated).toBe("2026-11-30");
  });
  test("fills the Section 25 contact details", () => {
    expect(JSON.stringify(currentTerms.sections[24])).toContain(
      "rose.cleaning.uk@icloud.com",
    );
    expect(JSON.stringify(currentTerms.sections[24])).toContain("07775170005");
  });
  test("database records the exact content hash of every published version", () => {
    // Editing a published document changes its hash and fails this test:
    // publish a new version file and migration instead.
    for (const terms of Object.values(termsVersions))
      expect(migration).toContain(`'${terms.version}','${termsHash(terms)}'`);
  });
});

describe("server-side acceptance check", () => {
  test("rejects missing acceptance", () => {
    expect(() =>
      requireTermsInput({ termsVersion: currentTerms.version }),
    ).toThrow("TERMS_REQUIRED");
    expect(() =>
      requireTermsInput({
        termsAccepted: false,
        termsVersion: currentTerms.version,
      }),
    ).toThrow("TERMS_REQUIRED");
  });
  test("rejects stale or missing versions", () => {
    expect(() =>
      requireTermsInput({ termsAccepted: true, termsVersion: "2020-01-01" }),
    ).toThrow("TERMS_VERSION_STALE");
    expect(() => requireTermsInput({ termsAccepted: true })).toThrow(
      "TERMS_VERSION_STALE",
    );
  });
  test("accepts the current version", () => {
    expect(
      requireTermsInput({
        termsAccepted: true,
        termsVersion: currentTerms.version,
      }),
    ).toBe(currentTerms.version);
  });
});

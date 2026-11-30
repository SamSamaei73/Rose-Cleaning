# Terms & Conditions and registration acceptance

## Published document

- Current version: `2026-11-11` (effective 11 November 2026, published 30 November 2026).
- Wording lives in `lib/legal/terms-2026-11-11.ts` exactly as supplied by the owner. Only
  formatting is applied when rendering (`components/terms-document.tsx`).
- Public pages: `/terms` (current) and `/terms/<version>` (permanent copy of every version).
- `lib/legal/terms.test.ts` pins the SHA-256 of each version to the hash stored by the
  migration. Editing a published file fails the test.

### Publishing a new version

1. Add `lib/legal/terms-<version>.ts` (never edit an old one) and register it in
   `lib/legal/terms.ts`; point `currentTerms` at it.
2. Add a migration that inserts the new `terms_versions` row with its hash, and moves
   `is_current` to it (clear the old row's flag first; the published fields are immutable).
3. Deploy the application and the migration together. Until both are live, signups are
   rejected with `TERMS_VERSION_STALE` rather than recorded against the wrong version.

## Acceptance records (`terms_acceptances`)

| Field | Source |
| --- | --- |
| `user_id` | Authenticated or newly created account, resolved on the server |
| `terms_version`, `content_sha256` | Resolved by the database from the current version |
| `accepted_at` | Database `now()` |
| `flow` | `email_signup`, `google_signup` or `onboarding` |

- Written only by `record_terms_acceptance` (service role). Clients can read their own rows;
  they cannot insert, update or delete. Rows cannot be updated, and are removed only with
  the account.
- No record is backfilled. Customers without a record (accounts created before publication,
  Google sign-in from the login page, or a failed save at signup) are kept in
  `/complete-profile` and must tick the checkbox there. `profile_complete()` requires an
  acceptance, so every booking RPC is blocked until one exists.
- Registration acceptance is separate from the per-booking `policy_versions`
  acknowledgement (Section 22), marketing preferences and cookie choices.

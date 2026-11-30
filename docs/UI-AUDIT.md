# UI/UX and functionality audit — 30 November 2026

Local environment only: `next dev` on `localhost:3000` against isolated local Supabase.
Production (`rosecleaning.uk`) was not changed or tested in this pass.

## Route and state checklist

| Area | Routes | Checked | Result |
| --- | --- | --- | --- |
| Public | `/`, `/services`, `/about`, `/contact`, `/office-quote`, `/book` | 320/390/768/1440 px, console, network, overflow | No overflow, console errors or failed requests |
| Legal | `/terms`, `/terms/2026-11-11`, `/privacy`, `/cancellation` | Same widths | Terms published; privacy and cancellation remain owner drafts |
| Account entry | `/login`, `/signup`, `/forgot-password`, `/complete-profile` | Validation, Terms consent, keyboard, mobile | Consent enforced; support launcher hidden on these forms |
| Customer | `/dashboard`, `services`, `book`, `requests`, `bookings`, `history`, `payments`, `profile`/`settings`, `support` | 390 and 1440 px, accessible names, touch targets | Fixed copy and touch target issues below |
| Admin | `/admin` overview, bookings, customers, cleaners, calendar, payments, feedback, support, outbox, catalogue, settings, account | Admin at 1440 (all) and 390 (core), super-admin at 1440 | Fixed mobile filter overlap |
| Permissions | Customer → `/admin`; admin → super-admin APIs; acceptance RLS | Connected and DB tests | Customer redirected; DB tests pass |

## Fixed

- Terms published and acceptance enforced (see `docs/TERMS.md`).
- Inline `.text-link` links were unstyled outside the auth form and looked like plain text.
- 32 action buttons had no `type`, so any inside a form defaulted to submit.
- Mobile support launcher covered form actions; now a compact icon button, hidden on
  account-entry forms. Support naming made formal; close control is a plain X.
- Admin bookings/cleaners search overlapped the status filter on phones.
- Customer profile exposed an internal note ("reliability score: unconfigured").
- "Clear draft" was a 24px touch target.
- Booking review and footer still described the Terms as drafts.

## Open risks

- Booking notes were intermittently empty in an automated journey that pressed Continue
  immediately after typing. With a short pause they always persisted (3/3 instrumented
  runs). Root cause not confirmed; worth a manual check with fast typing on a phone.
- Staff accounts opening `/dashboard` see an empty customer dashboard rather than being
  sent to `/admin`.
- Pre-existing connected-test failures, identical on `main`: `auth.spec` (unverified login
  returns 403, test expects 400), `auth-reliability.spec` and `managed.spec` (local staff
  handoff password is stale / forced change). `admin-workspace.spec` times out under the
  dev server on both branches.

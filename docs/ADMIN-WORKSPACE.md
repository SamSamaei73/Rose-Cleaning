# Rose admin workspace

The approved Midnight Glass workspace and pale Studio Glass sidebar are implemented at `/admin`. The public website uses a route-group layout; public URLs and the homepage are unchanged. Login and mandatory first-use password change have their own admin access layout.

## Run locally

Use the existing ignored `.env.development.local` and the isolated Supabase stack. Never replace `.env.local` with demo data.

```sh
# With local Docker/Supabase already running:
npx supabase migration up --local
npm run dev:local
# Or use the tested production build against local Supabase:
npm run build:local
npm run start:local -- --hostname 127.0.0.1
```

Open `http://localhost:3000/admin` or `/admin/login`. Stop the existing server before starting another on port 3000. `ROSE_LOCAL_DEVELOPMENT=true` adds an explicit local label in the admin header, including when using `next start`. No additional production staff accounts are provisioned by this update. Existing owner passwords are not reset.

## Changes and migrations

- `0015_admin_overview.sql`: postcode-to-borough cache, staff-only customer directory, operational statistics. Existing cleaners with unknown creation dates retain null dates and are excluded from new-cleaner totals.
- `0016_cleaner_records.sql`: active/onboarding/inactive status, private operational details, restricted documents/check records, `cleaner-private` Storage bucket. The original scheduling mutation and confirmed-allocation protections remain in use.
- `0017_offline_payments.sql`: receipt details, idempotency, staff actor, booking/customer balances, atomic offline receipt mutation. Historical provider records are retained; successful non-test receipts reduce balances. A job's status never implies payment.
- `0018_staff_notifications.sql`: operational events and per-staff read state. The existing email delivery outbox is retained separately. Existing actionable requests are included with their real creation timestamps.

Sidebar routes: `/admin`, `/admin/bookings`, `/admin/calendar`, `/admin/cleaners`, `/admin/customers`, `/admin/catalogue`. Cleaner detail/add routes: `/admin/cleaners/[id]` and `/admin/cleaners/new`. Messages: `/admin/support?conversation=[id]`. Booking details retain `/admin/bookings/[id]`; receipts are in `#payments`. Staff account controls link to `/admin/account` and password change. Existing settings, payment history, feedback and email outbox routes remain protected and available without standalone navigation entries.

Bookings use existing status transitions and availability checks. Changes to an agreed appointment/quote are proposals requiring customer acceptance; confirmed capacity remains held until acceptance/cancellation. Named cleaner choices cannot be silently replaced. Tables open an accessible dialog with valid operational actions. Booking history, allocations and payments are retained.

## Geographic data

The overview contains 33 actual London local-authority boundaries from [GLA's official London Borough GIS layer](https://gis.london.gov.uk/arcgis/rest/services/apps/planning_data_map_02/MapServer/301). The source describes these as 2017 official polygons, maintained monthly. `scripts/geo/update-london-boundaries.mjs` downloads the layer, checks the complete unique code set, generalises it to 90 metres for display and writes source/edition/retrieval/hash metadata into `data/london-boroughs.json`. The underlying British National Grid geometry is uniformly scaled without inventing locations. Contains Ordnance Survey data © Crown copyright and database right; [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Postcodes resolve against the [ONS Postcode Directory August 2026 hosted table](https://www.arcgis.com/home/item.html?id=189f78ab06fd4df4a35fe806d022c563), using `pcds` and `lad26cd`. Only postcode strings are sent to the public ONS API, never names, full addresses or booking data. Successful lookups are cached in Postgres with source and timestamp; outbound failure leaves records explicitly unmapped. Up to 100 pending default-address rows are processed per overview visit; remaining rows stay visible as lookup pending. Outside-London, no-address and unresolved records appear in the unmapped filter. Each non-staff account is counted once, using its unique default address; bookings never drive the count. Geography refresh is an operational maintenance task when a new ONS edition is adopted, not a source of fabricated points.

## Cleaner evidence

Owner confirmation of the actual engagement arrangement remains required. Records default to “Not confirmed”; no universal card or DBS requirement is invented. The restricted UI links to [official right-to-work guidance](https://www.gov.uk/check-job-applicant-right-to-work), [role-dependent DBS eligibility](https://www.gov.uk/find-out-dbs-check) and [employment-status guidance](https://www.gov.uk/employment-status), checked 29 November 2026. Employee right-to-work checks apply before employment; the appropriate evidence and DBS level depend on the arrangement/role. An uploaded document or active scheduling status is not legal certification.

Only super-admins can upload/download evidence or append a check record. The private bucket and metadata have independent restrictions. Files are capped at 5 MB; JPEG/PNG/WebP images are decoded and re-encoded, PDF signatures/end markers are checked and PDFs are served only as downloads with `nosniff` and sandbox headers. Check decisions, dates and notes are append-only and attributed to their actor. Retention/erasure procedures require the owner's approved policy; routine controls do not delete business history.

## Payments and notifications

There is no checkout, card collection, payment link or automated charge. Staff record externally received GBP amounts as integer pence with date/time (Europe/London), method, reference and optional customer-visible note. The database locks the booking when calculating its current balance, rejects overpayments, preserves receipt history and makes retries idempotent. Test provider transactions remain visible but do not count as money received. Staff-only payment APIs check roles independently of page protection. Refund/correction/waiver policies are not invented; these need an explicit approved workflow if required.

The notification drawer loads database events, saves individual/all read state per staff member, links to the exact booking/conversation and reconciles every 15 seconds while the page is visible. Message counts also come from persisted unread messages. Human chat still uses the existing authorised messages API and private Realtime/SSE feed. No email provider has been activated by this work; local email remains in preview mode. Contact notifications retain `rose.cleaning.uk@icloud.com` as recipient.

## Verification

`TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:db` creates a disposable database and exercises upgrades, RLS, role restrictions, quote validation, named/team availability, simultaneous confirmations, offline receipt idempotency/balances, restricted evidence and independent notification read state.

Targeted unit tests: `npx vitest run lib/payments.test.ts lib/managed-pricing.test.ts lib/scheduling.test.ts lib/security.test.ts`.

Focused connected workflow: `npx playwright test --config=playwright.connected.config.ts tests/connected/admin-workspace.spec.ts`. It creates and removes its own labelled local identities and records; it never changes the owner's admin credentials. Screenshots are ignored files `.local/admin-desktop.png` and `.local/admin-mobile.png`. The older `managed.spec.ts` uses the initial credential handoff and should not be used after an owner changes their password; the new workspace test uses disposable identities instead.

Staff login/password visibility and first-use password-change check against a local production build: `ROSE_TEST_PRODUCTION=true npx playwright test --config=playwright.connected.config.ts tests/connected/admin-login.spec.ts`. Without that flag the same check exercises both loopback aliases in development; production origin checks intentionally require the configured site origin.

Verified locally on 29 November 2026: production build (including TypeScript), targeted ESLint, 25 unit tests, disposable database/security/concurrency tests, and both connected browser checks passed. The browser workflow verified 390px navigation/layout, cleaner persistence, customer request/confirmation/completion, unchanged unpaid state at completion, a persisted partial receipt visible to the customer, private Storage restrictions, customer/staff messages and notification read state after refresh. The local Supabase Auth/Postgres/Storage and GLA/ONS data sources were exercised. Production Supabase and external email delivery were not modified or verified by this update.

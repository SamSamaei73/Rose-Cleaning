# Managed customer and staff application

This extension preserves the public website, official logo and existing Supabase
records. New work uses the existing booking, pricing, authentication, notification
and account-data systems. It does not enable live payments or deploy to production.

## Run the verified local application

The current workspace has an isolated Supabase stack on `127.0.0.1:54331` and an
ignored, owner-readable `.env.development.local`. The original `.env.local` is
unchanged. Next.js development loads the local override first.

```sh
npm run dev:local
```

- Website and customer entry: <http://localhost:3000>
- Customer services: <http://localhost:3000/dashboard/services>
- Staff login: <http://localhost:3000/admin/login>
- Local verification/recovery mail inbox: <http://localhost:54324>

Local accounts actually provisioned are `admin@rose.test`, `superadmin@rose.test`
and the fictional demo customer `customer@rose.test`. These are reserved test
identities, not functioning inboxes. Both staff accounts require a password change
before operational access. Read their generated credentials **once in your own
interactive terminal**:

```sh
node scripts/reveal-staff-credentials.mjs
```

The command removes the mode-0600 handoff file after displaying it. Store the
credentials securely. Bootstrap never resets an existing password. If the handoff
has already been consumed, use the locally delivered password recovery flow.

The local demo has two fictional cleaners. Three days after initial seeding,
Alex has a confirmed morning visit while Morgan remains free for a single-cleaner
job. Five days after seeding both cleaners have recorded leave. Other eligible
days remain available. These are persisted records and scheduling exceptions,
not random calendar patterns. Sample rates are explicitly labelled; the safe
production seed contains no sample customers, cleaners or rates.

## Set up another isolated local stack

Use Node 22+, npm, Docker and the Supabase CLI. The CLI was verified at 3.4.0.
On this Mac, Docker runs through Colima. A separate Docker config avoids the old
Desktop credential helper without modifying its credentials.

```sh
npm ci
colima start --cpu 2 --memory 4 --disk 30 --vm-type vz
mkdir -p .local/docker
chmod 700 .local/docker
printf '{}\n' > .local/docker/config.json
chmod 600 .local/docker/config.json
export DOCKER_CONFIG="$PWD/.local/docker"
export DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"
npx supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor
umask 077
npx supabase status -o env > .local/supabase-status.env
node scripts/configure-local.mjs
npm run staff:bootstrap
npm run dev:local
# In a second terminal after the app is ready:
npm run seed:local
```

`configure-local.mjs` rejects non-loopback API/database targets, writes the local
override, and loads `supabase/demo-seed.sql` behind an explicit local-session
guard. `seed-local-demo.mjs` uses the existing server quote and booking functions.
Repeat seeding preserves existing accounts and bookings. Do not use the local
seed or reset commands against a hosted project.

## Routes

Customer routes are `/dashboard`, `/dashboard/services`,
`/dashboard/services/[slug]`, `/dashboard/bookings`, `/dashboard/bookings/[id]`,
`/dashboard/history`, `/dashboard/payments`, `/dashboard/support` and
`/dashboard/profile`. Existing `/dashboard/requests`, `/dashboard/settings`,
`/dashboard/book` and `/staff` routes remain available.

Missing required customer details lead to `/complete-profile`, preserving the
intended destination. Public `/services`, `/book` estimates and support remain
available. Staff bypass customer onboarding and use `/admin/login`,
`/admin/change-password` and `/admin`. Staff areas include bookings, calendar,
customers, cleaners, catalogue, support, feedback, payments, settings and outbox.

## Migrations and permissions

Apply migrations in order, after backing up and reviewing the intended hosted
project. Existing migrations `0001`–`0005` are preserved.

| Migration | Addition |
|---|---|
| `0006_workflow_statuses` | New controlled booking states |
| `0007_customer_operations` | Staff roles, structured addresses, cleaner schedules and allocations, private feedback, complaints, payments, audit and reliability placeholders |
| `0008_cleaner_scheduling` | Profile enforcement, atomic team reservations, start/completion events and assignment checks |
| `0009_private_support` | Guest sessions, conversations/messages, private Storage and Realtime policies |
| `0010_operational_mutations` | Atomic onboarding and audited settings/sample-price publication |
| `0011_complaint_responses` | Append-only staff responses and complaint status |
| `0012_cleaner_management` | Audited cleaner schedules and unavailable periods |
| `0013_operational_readiness` | Unread counts and database ownership checks |
| `0014_scheduling_selection` | Public cleaner-selection restrictions and reassignment checks |

Every application table has RLS. Browser database clients have no operational
write or role-management grants. Server routes validate identity and operation
before using the service key; privileged database functions independently check
the actor. Roles come from `staff_members`, never user-editable Auth metadata.
Only super-admins can archive records or change staff access. Archive preserves
linked booking/payment/audit history. Permanent erasure remains a separate,
authorised procedure; customers retain their deletion-request and export paths.

The `booking-private` Storage bucket is private and limited to JPEG/PNG/WebP up
to 5 MB. Uploads pass through an ownership-checked route, decode and re-encode to
WebP, strip metadata, limit decoded pixels and use random object names. Protected
downloads check identity on every request. No public object URL is used.

Guest support uses a random HttpOnly session cookie with a hashed database token
and a disclosed 30-day lifetime. A conversation ID or entered email never grants
access. Guest histories are not automatically merged into customer accounts.
Authenticated customers see only their own conversations. Private Supabase
Realtime broadcasts invalidate message views through an authorised server event
stream; reconnects and polling reconcile persisted history. The server key never
enters the browser. Staff availability expires after 75 seconds without a heartbeat.

## Pricing and scheduling

The existing integer-pence calculator now supports configured service options,
requested hours, frequency adjustments and date adjustments. The browser's total
is never accepted. Signed quotes include the draft and the full calculation;
changed details/prices require another review. Accepted quote, pricing version,
address and selected options remain booking snapshots.

Only explicitly bookable services enter the calculator. Office and unconfigured
specialist services stay quote-only. Staff edits in this stage publish **sample**
pricing versions, never live charges. No Stripe integration was introduced and
no booking status creates a payment record.

Availability checks active cleaners, service suitability, postcode prefixes,
weekly hours, leave/exceptions, complete duration including extras, team size,
buffers and existing allocations. The whole possible arrival interval plus
duration is reserved conservatively. Each required cleaner gets an allocation;
a PostgreSQL exclusion constraint prevents overlaps, including simultaneous
confirmations. Selecting a named cleaner never removes other required team
members and does not permit silent substitution. Pending requests reserve nothing.

Times are stored as `timestamptz`, with operational windows interpreted in
Europe/London. Scheduled times and actual start/completion events are separate.
Messages do not confirm bookings. Cancellation records a status change; configured
notice can require contacting Rose. Proposals retain an existing allocation until
customer acceptance or cancellation. Reassignment and acceptance recheck capacity.

## Auth, email and production provisioning

Set Supabase Auth Site URL to the exact application origin and allow
`<origin>/auth/callback`. Preserve PKCE or the documented token-hash callback
template from `CUSTOMER-SETUP.md`. Verification, recovery and magic-link sign-in
use Supabase Auth. Guest conversation email is only a follow-up address.

Contact forwarding remains `rose.cleaning.uk@icloud.com`. This is a recipient,
not a sender or administrator identity. Real notifications require the configured
Resend key, an authorised verified `EMAIL_FROM`, and explicit
`EMAIL_SEND_ENABLED=true`. Local notification sending is disabled. Local Auth
messages go to Mailpit; this does not verify real inbox delivery or a production
Resend sender.

Production bootstrap requires two distinct owner-approved staff email addresses,
protected Supabase configuration and `ROSE_BOOTSTRAP_PRODUCTION=owner-approved`.
Run `scripts/bootstrap-staff.mjs` from that protected environment. It refuses
reserved `.test` identities on hosted projects, preserves existing passwords,
assigns server-managed roles and requires a first-use password change. New hosted
accounts also need verified email; use the account's verification flow. No public
bootstrap endpoint exists. No production staff accounts were provisioned here.

## Verification

Verified locally on 28 November 2026: 44 unit tests and 8 deployment-script tests,
the SQL upgrade/RLS/concurrency suite, and three connected browser tests passed.
The connected Auth test exercised real verification, recovery and magic-link
emails through Mailpit. TypeScript, ESLint and the production build also passed.
This verifies the isolated local services, not the hosted production project.

```sh
npm run typecheck
npm run lint
npm test
TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run test:db
npm run test:managed
npm run build:local
```

The database suite creates and removes its own disposable database. It first
tests the legacy schema, upgrades existing fixtures, and verifies onboarding,
ownership/RLS, role restrictions, named/team scheduling, controlled transitions
and races between independent confirmations. Connected tests use local Auth,
Postgres, Storage, Realtime and Mailpit; they must never point at production.
The main workflow verifies refresh persistence, price tampering, idempotency,
guest/customer isolation, staff replies, private images and complaint responses.
The mobile test completes the actual service request form at 390 px width.
Screenshots are in ignored `.local/managed-qa`.

## Owner inputs and limits

- Final approved prices, fees, promotions and service-specific operating rules.
- The two intended production staff emails and verification of their inboxes.
- Real cleaner identities, approved photos, skills, coverage, working hours,
  buffers, team requirements and leave records.
- Customer reliability criteria. The score remains unconfigured and applies no penalties.
- Final cancellation/rescheduling, retention and other policy approvals.
- An authorised transactional sender and a separate production deployment review.

There are no cleaner self-registration/dashboard features, marketplace payouts,
AI/voice support, live charges or native apps. Local test records are fictional.
The old `APP_MODE=demo` preview remains ephemeral; use the connected local stack
above to inspect actual persistence and the full new feature set.

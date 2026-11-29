# Staff authentication and deployment

The production application is https://rosecleaning.uk; staff sign in at
`/admin/login`. It uses the existing hosted Supabase project `tsnbceddjcdtjvijldpf`.
`npm run dev:local` uses the separate loopback Supabase stack. Accounts and password
changes in one Auth store do not create or update accounts in the other.
`admin@rose.test` and `superadmin@rose.test` are local development identities only.

## Incident diagnosis — 29 November 2026

A fresh production browser login returned HTTP 400 with the password-error message
and no session cookie. The matching Supabase Auth log at 20:45:32 UTC recorded
`POST /token`, `grant_type=password`, `invalid_credentials`, HTTP 400 and the
production referer. The attempted local identity did not exist in production.
The production store contained one existing customer and no `staff_members` rows.
No customer account was promoted or reset during diagnosis.

Compiled public configuration, private runtime configuration and the existing
production credentials matched by key fingerprints. The Auth Site URL and callback
allowlist pointed at the correct HTTPS domain. The deployment/startup scripts do
not seed accounts or reset passwords. Old invalid-refresh-token log entries are
distinct from the reproduced fresh-session password rejection.

Login now distinguishes invalid credentials (401), verification/access failures
(403), rate limits (429), and unavailable Auth/profile/role services (503).
Staff-role query errors cannot silently become a missing-role decision. Unexpected
failures log a random reference, stage and safe provider/database code, never an
email, password, token, response body or secret key. Local Rose test accounts on a
hosted project receive an explicit local-only message before credential exchange.

The connected local operational check also exposed support read receipts rejecting
Postgres timestamps containing a UTC offset. That validation now accepts offsets,
preserves microsecond precision and caps future instants. The local browser workflow
verified cleaner/hour edits, booking confirmation and completion, offline payment
persistence without automatic charging, private attachments, customer/staff messages,
notification read state and role restrictions. This does not establish those writes
or either intended staff login on production; those remain pending provisioning.

## Provision the intended production accounts once

Obtain two distinct, owner-approved real email addresses. Load the **production**
configuration into a protected local environment file outside version control:

```text
NEXT_PUBLIC_SUPABASE_URL=<existing hosted project URL>
SUPABASE_SERVICE_ROLE_KEY=<matching server key>
NEXT_PUBLIC_SITE_URL=https://rosecleaning.uk
ROSE_BOOTSTRAP_ADMIN_EMAIL=<approved admin email>
ROSE_BOOTSTRAP_SUPER_ADMIN_EMAIL=<approved super-admin email>
ROSE_BOOTSTRAP_PRODUCTION=owner-approved
```

Run from the repository root with Node 22, using the actual protected file path:

```sh
node --env-file=/private/path/production-staff.env scripts/bootstrap-staff.mjs
node scripts/reveal-staff-credentials.mjs .local/staff-production-credentials-once.json
```

The second command is for the owner's interactive terminal, not CI, logs or screen
recordings. Production credentials and official one-time Auth activation links go
into a separate mode-0600 handoff. Open each activation link and change the temporary
password before operational access. Never use the local handoff on the live site.
Existing passwords and roles are preserved; mismatched roles require the authorised
role-management workflow. Rerunning bootstrap does not reset passwords or regenerate
an existing user's activation link. Use official password recovery for an activated
existing account, or resend verification for an unconfirmed email account.

After activation:

```sh
node --env-file=/private/path/production-staff.env scripts/check-staff-accounts.mjs
```

This read-only check verifies each identity, profile, protected role and activation
state. It is **not** proof of browser login. Complete fresh browser sign-in for both
roles on the real domain, refresh, direct protected navigation, permissions checks
and logout before reporting production staff access as working.

Keep provisioning outside builds, seeds and startup. Deployments preserve Auth
users and protected roles in Postgres. Existing readiness probes verify the required
database schema; the operational account check above separately identifies missing
staff provisioning. Do not reset the database or loosen RLS to repair login.

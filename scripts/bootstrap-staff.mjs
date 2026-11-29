import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const local =
  url && ["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname);
if (!url || !process.env.SUPABASE_SERVICE_ROLE_KEY)
  throw new Error(
    "Supabase URL and server service key are required in protected configuration.",
  );
const emails = [
  process.env.ROSE_BOOTSTRAP_ADMIN_EMAIL || (local ? "admin@rose.test" : ""),
  process.env.ROSE_BOOTSTRAP_SUPER_ADMIN_EMAIL ||
    (local ? "superadmin@rose.test" : ""),
];
if (
  emails.some((e) => !e || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) ||
  emails[0].toLowerCase() === emails[1].toLowerCase()
)
  throw new Error("Supply two distinct owner-approved staff email addresses.");
if (!local && emails.some((e) => /\.(test|invalid|example)$/i.test(e)))
  throw new Error(
    "Reserved test identities cannot receive production staff roles.",
  );
if (!local && process.env.ROSE_BOOTSTRAP_PRODUCTION !== "owner-approved")
  throw new Error(
    "Production bootstrap requires explicit owner-approved target configuration.",
  );
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const users = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  users.push(...data.users);
  if (data.users.length < 200) break;
}
const handoffPath = ".local/staff-credentials-once.json";
let handoffExists = false;
try {
  await access(handoffPath);
  handoffExists = true;
} catch {}
if (
  handoffExists &&
  emails.some(
    (email) =>
      !users.some((u) => u.email?.toLowerCase() === email.toLowerCase()),
  )
)
  throw new Error(
    "An unread credential handoff already exists. Reveal and securely store it before provisioning more accounts.",
  );
const credentials = [];
for (const [i, email] of emails.entries()) {
  const role = i ? "super_admin" : "admin";
  let user = users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  let password;
  if (!user) {
    password = randomBytes(24).toString("base64url") + "!a7";
    const result = await db.auth.admin.createUser({
      email,
      password,
      email_confirm: local,
      user_metadata: {
        full_name: local ? `LOCAL DEVELOPMENT ${role}` : "Rose staff",
      },
    });
    if (result.error) throw result.error;
    user = result.data.user;
  }
  const existing = await db
    .from("staff_members")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data && existing.data.role !== role)
    throw new Error(
      `Existing role for ${email} differs. Use the audited super-admin role workflow.`,
    );
  if (!existing.data) {
    const result = await db
      .from("staff_members")
      .insert({ user_id: user.id, role, must_change_password: true });
    if (result.error) throw result.error;
  }
  if (password)
    credentials.push({
      email,
      role,
      temporaryPassword: password,
      localDevelopmentOnly: local,
    });
  console.log(
    `${email}: ${role}; ${password ? "created, password change required" : "existing account preserved; password not reset"}`,
  );
}
if (credentials.length) {
  await mkdir(".local", { recursive: true, mode: 0o700 });
  const path = ".local/staff-credentials-once.json";
  await writeFile(
    path,
    JSON.stringify(
      {
        loginUrl: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/admin/login`,
        accounts: credentials,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    "Credentials saved in an owner-readable one-time handoff. Run node scripts/reveal-staff-credentials.mjs in your own terminal.",
  );
}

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
// Production and local credentials must never share a handoff or be mistaken
// for accounts in the other Auth project.
const handoffPath = local
  ? ".local/staff-credentials-once.json"
  : ".local/staff-production-credentials-once.json";
const loginOrigin = new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000");
if (!local && loginOrigin.protocol !== "https:")
  throw new Error("Production staff provisioning requires the HTTPS site URL.");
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
  let activationUrl;
  if (!user) {
    password = randomBytes(24).toString("base64url") + "!a7";
    const name = local ? `LOCAL DEVELOPMENT ${role}` : "Rose staff";
    const result = local
      ? await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } })
      : await db.auth.admin.generateLink({ type: "signup", email, password, options: { data: { full_name: name } } });
    if (result.error) throw result.error;
    user = result.data.user;
    if (!local) {
      // The official Auth activation token stays in the private handoff. No
      // inbox is treated as verified until this one-time link is completed.
      const activation = new URL("/auth/callback", loginOrigin);
      activation.searchParams.set("token_hash", result.data.properties.hashed_token);
      activation.searchParams.set("type", "signup");
      activation.searchParams.set("next", "/admin");
      activationUrl = activation.toString();
    }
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
      ...(activationUrl ? { activationUrl, instruction: "Open the one-time activation link, then set a new password before using the staff dashboard." } : {}),
      localDevelopmentOnly: local,
    });
  console.log(
    `${email}: ${role}; ${password ? "created, password change required" : "existing account preserved; password not reset"}`,
  );
}
if (credentials.length) {
  await mkdir(".local", { recursive: true, mode: 0o700 });
  await writeFile(
    handoffPath,
    JSON.stringify(
      {
        loginUrl: new URL("/admin/login", loginOrigin).toString(),
        supabaseProject: new URL(url).hostname,
        accounts: credentials,
      },
      null,
      2,
    ),
    { flag: "wx", mode: 0o600 },
  );
  console.log(
    `Credentials saved privately. Run node scripts/reveal-staff-credentials.mjs ${handoffPath} in your own terminal.`,
  );
}

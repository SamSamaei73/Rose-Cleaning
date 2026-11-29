// Read-only provisioning check. This does not replace a production browser test.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Load the protected configuration for the intended Supabase project.");
const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
const targets = [
  [process.env.ROSE_BOOTSTRAP_ADMIN_EMAIL || (local ? "admin@rose.test" : ""), "admin"],
  [process.env.ROSE_BOOTSTRAP_SUPER_ADMIN_EMAIL || (local ? "superadmin@rose.test" : ""), "super_admin"],
];
if (targets.some(([email]) => !email) || targets[0][0].toLowerCase() === targets[1][0].toLowerCase())
  throw new Error("Supply distinct owner-approved ROSE_BOOTSTRAP_ADMIN_EMAIL and ROSE_BOOTSTRAP_SUPER_ADMIN_EMAIL.");
if (!local && targets.some(([email]) => /\.(test|invalid|example)$/i.test(email)))
  throw new Error("Local test identities are not production staff accounts.");
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const users = [];
for (let page = 1; ; page++) {
  const result = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (result.error) throw new Error("Unable to read the Auth user store. Check the matching server key.");
  users.push(...result.data.users);
  if (result.data.users.length < 200) break;
}
console.log(`Checking ${local ? "LOCAL" : "PRODUCTION"} project ${new URL(url).hostname}`);
for (const [email, role] of targets) {
  const user = users.find(u => u.email?.toLowerCase() === email.toLowerCase());
  const issues = [];
  if (!user) issues.push("Auth identity missing");
  else {
    if (!user.email_confirmed_at) issues.push("email activation pending");
    if (user.banned_until && Date.parse(user.banned_until) > Date.now()) issues.push("Auth account disabled");
    const [profile, member] = await Promise.all([
      db.from("profiles").select("id").eq("id", user.id).maybeSingle(),
      db.from("staff_members").select("role,must_change_password,disabled_at").eq("user_id", user.id).maybeSingle(),
    ]);
    if (profile.error || member.error) issues.push("profile/role query failed; check migrations and grants");
    else {
      if (!profile.data) issues.push("profile missing");
      if (!member.data || member.data.role !== role) issues.push("expected protected role missing");
      if (member.data?.disabled_at) issues.push("staff access disabled");
      if (member.data?.must_change_password) issues.push("first-use password change pending");
    }
  }
  console.log(`${role}: ${issues.length ? issues.join("; ") : "identity, profile and role ready"}`);
  if (issues.length) process.exitCode = 1;
}

import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (
  !url ||
  !["127.0.0.1", "localhost"].includes(new URL(url).hostname) ||
  process.env.ROSE_LOCAL_DEVELOPMENT !== "true"
)
  throw new Error(
    "Fictional fixtures require the isolated local Supabase configuration.",
  );
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const email = "customer@rose.test";
let user;
for (let page = 1; ; page++) {
  const result = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (result.error) throw result.error;
  user = result.data.users.find((u) => u.email === email) || user;
  if (result.data.users.length < 200) break;
}
if (!user) {
  const password = randomBytes(24).toString("base64url") + "!a8";
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: "Jamie — local demo customer" },
  });
  if (created.error) throw created.error;
  user = created.data.user;
  const path = ".local/staff-credentials-once.json";
  const handoff = JSON.parse(await readFile(path, "utf8"));
  handoff.accounts.push({
    email,
    role: "customer",
    temporaryPassword: password,
    localDevelopmentOnly: true,
  });
  await writeFile(path, JSON.stringify(handoff, null, 2), { mode: 0o600 });
}
const addresses = await db
  .from("addresses")
  .select("id")
  .eq("customer_id", user.id)
  .eq("is_default", true)
  .maybeSingle();
if (addresses.error) throw addresses.error;
const completed = await db.rpc("complete_profile", {
  p_actor: user.id,
  p_profile: { full_name: "Jamie — local demo customer", phone: "07700900123" },
  p_address: {
    id: addresses.data?.id,
    label: "Fictional home",
    line1: "10 Local Demo Road",
    city: "London",
    postcode: "SW1A 1AA",
    is_default: true,
  },
});
if (completed.error) throw completed.error;
// The fictional local customer stands in for someone who accepted the Terms
// during onboarding; without this the account is held at /complete-profile.
const accepted = await db.rpc("record_terms_acceptance", {
  p_actor: user.id,
  p_version: (
    await db.from("terms_versions").select("version").eq("is_current", true).single()
  ).data?.version,
  p_flow: "onboarding",
});
if (accepted.error) throw accepted.error;
const date = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
const draft = {
  serviceId: "regular",
  propertyType: "flat",
  bedrooms: 1,
  bathrooms: 1,
  address: "10 Local Demo Road\nLondon",
  postcode: "SW1A 1AA",
  extras: [],
  frequency: "weekly",
  date,
  windowId: "morning",
  cleanerId: "60000000-0000-4000-8000-000000000001",
  pets: "",
  access: "",
  notes: "Fictional local demonstration only.",
};
const site = process.env.NEXT_PUBLIC_SITE_URL;
const response = await fetch(`${site}/api/estimate`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: site },
  body: JSON.stringify(draft),
});
const estimated = await response.json();
if (!response.ok || estimated.quote?.version !== "local-sample-v1")
  throw new Error("Start the local app with its sample catalogue first.");
const existing = await db
  .from("bookings")
  .select("id,status")
  .eq("customer_id", user.id)
  .eq("idempotency_key", "a0000000-0000-4000-8000-000000000001")
  .maybeSingle();
if (existing.error) throw existing.error;
if (!existing.data) {
  const booking = await db
    .rpc("submit_booking", {
      p_actor: user.id,
      p_key: "a0000000-0000-4000-8000-000000000001",
      p_draft: draft,
      p_quote: estimated.quote,
      p_policy: null,
    })
    .single();
  if (booking.error) throw booking.error;
  const operator = await db
    .from("staff_members")
    .select("user_id,must_change_password")
    .eq("role", "super_admin")
    .is("disabled_at", null)
    .limit(1)
    .single();
  if (operator.error) throw operator.error;
  try {
    const unlocked = await db
      .from("staff_members")
      .update({ must_change_password: false })
      .eq("user_id", operator.data.user_id);
    if (unlocked.error) throw unlocked.error;
    const confirmed = await db
      .rpc("transition_booking", {
        p_actor: operator.data.user_id,
        p_id: booking.data.id,
        p_revision: 1,
        p_action: "confirm",
      })
      .single();
    if (confirmed.error) throw confirmed.error;
  } finally {
    await db
      .from("staff_members")
      .update({ must_change_password: operator.data.must_change_password })
      .eq("user_id", operator.data.user_id);
  }
}
console.log(
  `Local demo ready: ${email}; partly booked ${date}; both cleaners on fictional leave ${new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)}. No production records or outgoing email were created.`,
);

import "server-only";
import { headers } from "next/headers";
import { safeDestination } from "./onboarding";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Session } from "../types";
import { isConfigured, isDemo } from "./config";
import { demoSession } from "./demo";
import { supabaseServer } from "./supabase";
import { accountUnavailable, missingSession } from "./auth-failures";
export const getSession = cache(async (): Promise<Session | null> => {
  if (isDemo()) return demoSession();
  if (!isConfigured()) return null;
  const db = await supabaseServer();
  const {
    data: { user },
    error,
  } = await db.auth.getUser();
  if (error) {
    if (missingSession(error)) return null;
    throw accountUnavailable("session", error);
  }
  if (!user || !user.email_confirmed_at) return null;
  const [
    { data: profile, error: profileError },
    { data: staff, error: staffError },
  ] = await Promise.all([
    db
      .from("profiles")
      .select("id,full_name,email,phone")
      .eq("id", user.id)
      .single(),
    db
      .from("staff_members")
      .select("user_id,role,must_change_password,disabled_at")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);
  if (profileError) throw accountUnavailable("profile", profileError);
  if (staffError) throw accountUnavailable("staff-role", staffError);
  return {
    user: { ...profile, email: user.email ?? profile.email },
    role: staff && !staff.disabled_at ? staff.role : "customer",
    mustChangePassword: Boolean(
      staff && !staff.disabled_at && staff.must_change_password,
    ),
    demo: false,
  };
});
export async function requireSession(staff = false) {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHENTICATED");
  if (staff && session.role === "customer") throw new Error("FORBIDDEN");
  if (session.mustChangePassword) throw new Error("PASSWORD_CHANGE_REQUIRED");
  return session;
}
export async function requirePageSession(staff = false) {
  if (!isDemo() && !isConfigured()) redirect("/login");
  const session = await getSession();
  if (!session) {
    const next = safeDestination(
      (await headers()).get("x-rose-path") || undefined,
    );
    redirect(
      staff ? "/admin/login" : `/login?next=${encodeURIComponent(next)}`,
    );
  }
  if (staff && session.role === "customer") redirect("/dashboard");
  if (session.mustChangePassword) redirect("/admin/change-password");
  return session;
}

import "server-only";
import { redirect } from "next/navigation";
import type { Session } from "../types";
import { isDemo } from "./config";
import { supabaseAdmin } from "./supabase";
import { dbError } from "./http";

export function safeDestination(value?: string, fallback = "/dashboard") {
  return value &&
    /^\/(dashboard|book|staff|admin|complete-profile|reset-password)(\/|\?|$)/.test(
      value,
    ) &&
    !/[\\\r\n]/.test(value)
    ? value
    : fallback;
}
export async function profileComplete(session: Session) {
  if (isDemo()) return true; // Existing explicitly ephemeral preview remains separate.
  const { data, error } = await supabaseAdmin().rpc("profile_complete", {
    p_actor: session.user.id,
  });
  dbError(error);
  return data === true;
}
export async function requireCompleteProfile(session: Session) {
  if (!(await profileComplete(session))) throw new Error("PROFILE_INCOMPLETE");
}
export async function customerDestination(session: Session, next?: string) {
  if (session.mustChangePassword) return "/admin/change-password";
  const target = safeDestination(
    next,
    session.role === "customer" ? "/dashboard" : "/admin",
  );
  if (session.role !== "customer" || (await profileComplete(session)))
    return target;
  return `/complete-profile?next=${encodeURIComponent(target)}`;
}
export async function requireCustomerProfile(
  session: Session,
  next = "/dashboard",
) {
  if (session.role === "customer" && !(await profileComplete(session)))
    redirect(
      `/complete-profile?next=${encodeURIComponent(safeDestination(next))}`,
    );
}

import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/server/supabase";
import type { EmailOtpType } from "@supabase/supabase-js";
import { getSession } from "@/lib/server/auth";
import { customerDestination } from "@/lib/server/onboarding";
import { siteUrl } from "@/lib/server/config";
import { finishGoogleSignIn } from "@/lib/server/google-auth";
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("provider") === "google")
    return NextResponse.redirect(await finishGoogleSignIn(url));
  const next =
    url.searchParams.get("type") === "recovery"
      ? "/reset-password"
      : url.searchParams.get("next") || "/dashboard";
  const safe =
    /^\/(dashboard|book|staff|admin|reset-password)(\/|\?|$)/.test(next) &&
    !next.includes("\\")
      ? next
      : "/dashboard";
  try {
    const db = await supabaseServer();
    const code = url.searchParams.get("code");
    const token = url.searchParams.get("token_hash");
    const type = url.searchParams.get("type");
    const result = code
      ? await db.auth.exchangeCodeForSession(code)
      : token &&
          type &&
          ["signup", "recovery", "magiclink", "email"].includes(type)
        ? await db.auth.verifyOtp({
            token_hash: token,
            type: type as EmailOtpType,
          })
        : { error: true };
    if (!result.error) {
      const session = await getSession();
      return NextResponse.redirect(
        new URL(
          safe === "/reset-password" || !session
            ? safe
            : await customerDestination(session, safe),
          siteUrl(),
        ),
      );
    }
  } catch {}
  return NextResponse.redirect(new URL("/login?error=link-expired", siteUrl()));
}

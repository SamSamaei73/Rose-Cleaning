import "server-only";
import { cookies } from "next/headers";
import { authSchema } from "../validation";
import { isDemo, siteUrl } from "./config";
import { AppError, rateLimit } from "./http";
import { supabaseServer } from "./supabase";
import { getSession } from "./auth";
import { customerDestination, safeDestination } from "./onboarding";
import { supabaseAdmin } from "./supabase";
import { startGoogleSignIn } from "./google-auth";
import { accountUnavailable, passwordFailure } from "./auth-failures";
import { recordTermsAcceptance, requireTermsInput } from "./terms";

export async function authenticate(request: Request, body: unknown) {
  const input = authSchema.parse(body);
  // Logout must remain available even when login attempts have hit their limit.
  if (input.action === "logout") {
    if (isDemo()) (await cookies()).delete("rose_demo");
    else {
      const { error } = await (
        await supabaseServer()
      ).auth.signOut({ scope: "local" });
      if (error) throw new AppError("Unable to sign out. Please try again.");
    }
    return { redirect: "/login" };
  }
  if (isDemo())
    throw new AppError(
      "Real account access is unavailable in the separate demo. Use the connected application to register.",
    );
  if (input.action === "google")
    return startGoogleSignIn(request, {
      ...input,
      termsVersion:
        input.intent === "signup" ? requireTermsInput(input) : undefined,
    });
  // Acceptance is checked before any account is created.
  const termsVersion =
    input.action === "signup" ? requireTermsInput(input) : undefined;
  await rateLimit(request, `auth:${input.action}`, 15);
  if (
    ["signup", "resend", "forgot", "magic"].includes(input.action) &&
    "email" in input
  ) {
    await rateLimit(
      request,
      `auth-email-minute:${input.email.toLowerCase()}`,
      1,
      60,
    );
    await rateLimit(
      request,
      `auth-email-hour:${input.email.toLowerCase()}`,
      5,
      3600,
    );
  }
  const db = await supabaseServer();
  const target = safeDestination(input.next);
  const redirectTo = `${siteUrl()}/auth/callback?next=${encodeURIComponent(target)}`;
  if (input.action === "login") {
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(
        new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname,
      ) && input.email.endsWith("@rose.test")
    ) {
      throw new AppError(
        "This is a local development account. Use your production staff email to sign in to this website.",
        400,
        { code: "LOCAL_ACCOUNT_ONLY" },
      );
    }
    const { data, error } = await db.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });
    if (error) throw passwordFailure(error);
    if (!data.user || !data.session) throw accountUnavailable("session");
    // One checked lookup distinguishes missing staff permission from a failed
    // database request, and verifies the new session before returning success.
    const session = await getSession();
    if (!session) throw accountUnavailable("session");
    if (target.startsWith("/admin") && session.role === "customer") {
      await db.auth.signOut({ scope: "local" });
      throw new AppError("This account does not have staff access.", 403, { code: "STAFF_ACCESS_REQUIRED" });
    }
    return {
      redirect: await customerDestination(session, target),
    };
  }
  if (input.action === "signup") {
    const { data, error } = await db.auth.signUp({
      email: input.email,
      password: input.password,
      options: { data: { full_name: input.name }, emailRedirectTo: redirectTo },
    });
    if (error)
      throw new AppError(
        "Unable to register. Check your details or try signing in.",
      );
    // Supabase returns an obfuscated user with no identities when the email
    // is already registered. Only a genuinely new account gets a record.
    if (data.user && data.user.identities?.length && termsVersion) {
      try {
        await recordTermsAcceptance(data.user.id, termsVersion, "email_signup");
      } catch (failure) {
        // The account exists but onboarding stays incomplete: the customer is
        // asked to accept again before any protected feature is available.
        console.error("Unable to record signup terms acceptance", {
          type: failure instanceof Error ? failure.message : "UnknownError",
        });
      }
    }
    return data.session
      ? { redirect: `/complete-profile?next=${encodeURIComponent(target)}` }
      : {
          verification: true,
          message:
            "Check your email to verify your account, then log in. If an account already exists, sign in or reset your password.",
        };
  }
  if (input.action === "resend") {
    const { error } = await db.auth.resend({
      type: "signup",
      email: input.email,
      options: { emailRedirectTo: redirectTo },
    });
    if (error)
      throw new AppError(
        "Unable to resend right now. Wait a minute and try again.",
      );
    return {
      message:
        "If this account needs verification, a new link has been requested. Check your inbox and junk folder.",
      verification: true,
    };
  }
  if (input.action === "forgot") {
    const { error } = await db.auth.resetPasswordForEmail(input.email, {
      redirectTo: `${siteUrl()}/auth/callback?next=/reset-password`,
    });
    if (error)
      throw new AppError(
        "Unable to request a reset link right now. Please try again.",
      );
    return {
      message:
        "If an account matches that email, a reset link has been requested. Check your inbox.",
    };
  }
  if (input.action === "magic") {
    const { error } = await db.auth.signInWithOtp({
      email: input.email,
      options: { shouldCreateUser: false, emailRedirectTo: redirectTo },
    });
    if (error)
      throw new AppError(
        "Unable to request a sign-in link right now. Please try again.",
      );
    return {
      message:
        "If an account matches that email, a sign-in link has been requested.",
    };
  }
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user?.email_confirmed_at) throw new Error("UNAUTHENTICATED");
  const { error } = await db.auth.updateUser({ password: input.password });
  if (error)
    throw new AppError(
      "Unable to update your password. Request a new reset link and try again.",
    );
  const { error: staffError } = await supabaseAdmin()
    .from("staff_members")
    .update({ must_change_password: false })
    .eq("user_id", user.id);
  if (staffError)
    throw new AppError(
      "Password saved, but account access could not be refreshed. Please try again.",
    );
  return { message: "Your password has been updated.", redirect: target };
}

import { AuthForm, type AuthKind } from "./auth-form";
import { isConfigured, isDemo } from "@/lib/server/config";
import { getSession } from "@/lib/server/auth";
import { customerDestination } from "@/lib/server/onboarding";
import { redirect } from "next/navigation";
import { currentTerms } from "@/lib/legal/terms";
const authErrors: Record<string, string> = {
  "google-sign-in":
    "Google sign-in was not completed. Please try again or use your email and password.",
  "google-cancelled":
    "Google sign-in was cancelled. You can try again or use your email and password.",
  "google-session-expired":
    "Your Google sign-in session expired. Please start again from this page.",
};
export async function AuthPage({
  kind,
  searchParams,
}: {
  kind: AuthKind;
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next =
    params.next &&
    /^\/(dashboard|book|staff|admin)(\/|\?|$)/.test(params.next) &&
    !params.next.includes("\\")
      ? params.next
      : "/dashboard";
  const session = await getSession();
  if (
    (kind === "login" || kind === "signup") &&
    session &&
    !(next.startsWith("/admin") && session.role === "customer")
  )
    redirect(await customerDestination(session, next));
  if (kind === "reset" && !(await getSession()))
    redirect("/forgot-password?error=link-expired");
  return (
    <AuthForm
      kind={kind}
      demo={isDemo()}
      configured={isConfigured()}
      next={next}
      termsVersion={currentTerms.version}
      error={
        params.error
          ? authErrors[params.error] ||
            "That email link is invalid or has expired. Request a new link and try again."
          : undefined
      }
    />
  );
}

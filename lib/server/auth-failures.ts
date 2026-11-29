import "server-only";
import { randomUUID } from "node:crypto";
import { AppError } from "./http";

type AuthStage = "password" | "session" | "profile" | "staff-role";
type ProviderFailure = { code?: string; status?: number; name?: string };
const knownCodes = new Set([
  "invalid_credentials", "email_not_confirmed", "user_banned",
  "over_request_rate_limit", "over_email_send_rate_limit",
  "session_not_found", "session_expired", "refresh_token_not_found",
  "refresh_token_already_used", "bad_jwt", "user_not_found",
  "unexpected_failure", "request_timeout",
]);

export function accountUnavailable(stage: AuthStage, error?: ProviderFailure) {
  const reference = randomUUID();
  // Never log messages, request bodies, headers, account identifiers or tokens.
  const code = error?.code;
  console.error("Rose authentication unavailable", {
    reference,
    stage,
    code: code && (knownCodes.has(code) || /^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(code))
      ? code : "UNEXPECTED",
    status: typeof error?.status === "number" ? error.status : undefined,
  });
  return new AppError(
    stage === "profile" || stage === "staff-role"
      ? "Your account details could not be loaded. Please try again shortly or contact Rose support."
      : "Sign-in is temporarily unavailable. Please try again shortly.",
    503,
    { code: "AUTH_UNAVAILABLE", reference },
  );
}

export function passwordFailure(error: ProviderFailure) {
  if (error.code === "invalid_credentials")
    return new AppError("We could not sign you in. Check your email and password.", 401, { code: "INVALID_CREDENTIALS" });
  if (error.code === "email_not_confirmed")
    return new AppError("Please verify your email before logging in.", 403, { code: "EMAIL_NOT_CONFIRMED" });
  if (error.code === "user_banned")
    return new AppError("This account is unavailable. Please contact Rose support.", 403, { code: "ACCOUNT_DISABLED" });
  if (error.status === 429 || error.code === "over_request_rate_limit")
    return new AppError("Too many sign-in attempts. Please wait a few minutes and try again.", 429, { code: "RATE_LIMIT" });
  return accountUnavailable("password", error);
}

export function missingSession(error: ProviderFailure) {
  return error.name === "AuthSessionMissingError" || [
    "session_not_found", "session_expired", "refresh_token_not_found",
    "refresh_token_already_used", "bad_jwt", "user_not_found", "user_banned",
  ].includes(error.code || "");
}

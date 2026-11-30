import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isDemo, siteUrl } from "./config";
import { digest } from "./signing";
import { supabaseAdmin } from "./supabase";
const errors: Record<string, [number, string]> = {
  INVALID_PAYMENT: [400, "Enter a valid payment amount and method."],
  INVALID_PAYMENT_DATE: [
    400,
    "The payment received date cannot be in the future.",
  ],
  PAYMENT_EXCEEDS_BALANCE: [
    409,
    "This amount exceeds the current outstanding balance. Refresh the record and check the payment.",
  ],
  TERMS_REQUIRED: [
    400,
    "Please accept the Terms and Conditions to create your account.",
  ],
  TERMS_VERSION_STALE: [
    409,
    "Our Terms and Conditions have been updated. Please review the latest version and accept it to continue.",
  ],
  PROFILE_INCOMPLETE: [
    409,
    "Complete your profile and default address before requesting a clean.",
  ],
  PASSWORD_CHANGE_REQUIRED: [
    403,
    "Change your temporary password before continuing.",
  ],
  NAMED_CLEANER_REQUIRED: [
    409,
    "The customer selected a specific cleaner. Ask the customer to change their request before replacing that cleaner.",
  ],
  CANCELLATION_NOTICE: [
    409,
    "Please contact Rose to discuss cancellation within the configured notice period.",
  ],
  CONVERSATION_CLOSED: [
    409,
    "This conversation is closed. Start a new conversation for more help.",
  ],
  IDEMPOTENCY_CONFLICT: [
    409,
    "This submission was already saved with different details. Start a new request to make changes.",
  ],
  INVALID_REQUEST: [
    400,
    "Check your service, property details and preferred date.",
  ],
  CLEANER_CONFLICT: [
    409,
    "This cleaner is assigned to an overlapping reserved visit. Choose another cleaner or time.",
  ],
  INVALID_CLEANER: [400, "Choose an active internal cleaner."],
  SETUP_REQUIRED: [
    503,
    "Connected mode needs Supabase and APP_SECRET configuration. See /setup.",
  ],
  UNAUTHENTICATED: [401, "Please sign in to continue."],
  FORBIDDEN: [403, "You do not have access to this action."],
  NOT_FOUND: [404, "This record could not be found."],
  QUOTE_CHANGED: [409, "The estimate has changed. Please review it again."],
  POLICY_CHANGED: [
    409,
    "The booking information has changed. Please review the current version.",
  ],
  CAPACITY_CONFLICT: [
    409,
    "That arrival window is now full. Please choose another.",
  ],
  UNAVAILABLE: [409, "That date or arrival window is no longer available."],
  AVAILABILITY_UNCONFIGURED: [
    409,
    "Configure working hours and capacity before confirming a visit.",
  ],
  PRICE_UNAPPROVED: [
    409,
    "Propose an approved quotation for the customer to accept before confirming.",
  ],
  INVALID_TRANSITION: [
    409,
    "This action is not available for the current status.",
  ],
  ACTIVE_RESERVATIONS: [
    409,
    "There are upcoming reservations. Resolve these before changing operational settings.",
  ],
  RATE_LIMIT: [
    429,
    "Too many attempts. Please wait a few minutes and try again.",
  ],
};
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public details?: unknown,
  ) {
    super(message);
  }
}
export function fail(error: unknown) {
  if (error instanceof ZodError)
    return NextResponse.json(
      { error: error.issues[0]?.message || "Check your details." },
      { status: 400 },
    );
  if (error instanceof AppError)
    return NextResponse.json(
      { error: error.message, details: error.details },
      { status: error.status },
    );
  const message = error instanceof Error ? error.message : "";
  const known = errors[message];
  if (known)
    return NextResponse.json(
      { error: known[1], code: message },
      { status: known[0] },
    );
  // Do not return provider or database errors to the browser.
  console.error("Rose operation failed", {
    type: error instanceof Error ? error.name : "UnknownError",
    code: message in errors ? message : "INTERNAL",
  });
  return NextResponse.json(
    {
      error:
        "We could not complete that action. Please try again or call Rose.",
    },
    { status: 500 },
  );
}
export function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const configured = new URL(siteUrl());
  if (origin === configured.origin) return;
  // Development can be opened through either loopback name. Only allow the
  // current request's own origin, with the configured scheme and port.
  if (process.env.NODE_ENV === "development" && origin) {
    try {
      const submitted = new URL(origin);
      const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
      // Next.js may normalise request.url to localhost in development; Host
      // retains the loopback address the browser actually opened.
      const requestHost =
        request.headers.get("host") || new URL(request.url).host;
      if (
        loopback.has(configured.hostname) &&
        loopback.has(submitted.hostname) &&
        submitted.host === requestHost &&
        submitted.protocol === configured.protocol &&
        submitted.port === configured.port
      )
        return;
    } catch {
      // Malformed origins fail the same check as untrusted origins.
    }
  }
  throw new AppError(
    "This request could not be verified. Reload the page and try again.",
    403,
  );
}
export async function readBody(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new AppError("Use a JSON request.", 415);
  const text = await request.text();
  if (text.length > 30000)
    throw new AppError("This submission is too large.", 413);
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("Check the submitted information.");
  }
}
const g = globalThis as typeof globalThis & {
  roseLimits?: Map<string, { count: number; expires: number }>;
};
export async function rateLimit(
  request: Request,
  scope: string,
  limit = 20,
  seconds = 600,
) {
  const ip =
    (process.env.VERCEL
      ? request.headers.get("x-vercel-forwarded-for")
      : request.headers.get("x-forwarded-for")
    )
      ?.split(",")[0]
      ?.trim() || "local";
  const key = digest(`${scope}:${ip}`);
  if (isDemo()) {
    const map = (g.roseLimits ??= new Map());
    for (const [k, v] of map) if (v.expires < Date.now()) map.delete(k);
    const value = map.get(key) ?? {
      count: 0,
      expires: Date.now() + seconds * 1000,
    };
    value.count++;
    map.set(key, value);
    if (value.count > limit) throw new Error("RATE_LIMIT");
  } else {
    const { data, error } = await supabaseAdmin().rpc("consume_rate_limit", {
      p_key: key,
      p_limit: limit,
      p_seconds: seconds,
    });
    if (error) throw new Error("Rate limit unavailable.");
    if (!data) throw new Error("RATE_LIMIT");
  }
}
export function dbError(error: { message: string; code?: string } | null) {
  if (error)
    throw new Error(
      error.message in errors ? error.message : "Database operation failed.",
    );
}

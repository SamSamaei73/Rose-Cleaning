import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  signIn: vi.fn(), signOut: vi.fn(), getUser: vi.fn(), query: vi.fn(),
  profileError: null as unknown, staffError: null as unknown,
  staff: null as null | { role: "admin" | "super_admin"; must_change_password: boolean; disabled_at: string | null },
}));
vi.mock("react", async (original) => ({ ...await original<typeof import("react")>(), cache: (fn: unknown) => fn }));
vi.mock("./server/supabase", () => ({
  supabaseServer: async () => ({
    auth: { signInWithPassword: state.signIn, signOut: state.signOut, getUser: state.getUser },
    from: (table: string) => {
      state.query(table);
      const result = () => table === "profiles"
        ? { data: { id: "staff-id", full_name: "Staff", email: "staff@example.com", phone: "" }, error: state.profileError }
        : { data: state.staff, error: state.staffError };
      return { select: () => ({ eq: () => ({ single: async () => result(), maybeSingle: async () => result() }) }) };
    },
  }),
  supabaseAdmin: vi.fn(),
}));
vi.mock("./server/http", async (original) => ({
  ...await original<typeof import("./server/http")>(), rateLimit: vi.fn(),
}));
import { authenticate } from "./server/auth-actions";
import { getSession } from "./server/auth";
import { fail } from "./server/http";

const request = new Request("https://rosecleaning.uk/api/auth", { method: "POST" });
const body = { action: "login", email: "staff@example.com", password: "  password-with-spaces  ", next: "/admin" };
const user = { id: "staff-id", email: "staff@example.com", email_confirmed_at: "2026-01-01" };
async function failure(input = body) {
  try { await authenticate(request, input); throw new Error("Expected rejection"); }
  catch (error) { const response = fail(error); return { status: response.status, ...await response.json() }; }
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_MODE", "connected");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rosecleaning.uk");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-public");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-private");
  vi.stubEnv("APP_SECRET", "a-test-only-application-secret-longer-than-32");
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.profileError = state.staffError = null;
  state.staff = { role: "admin", must_change_password: false, disabled_at: null };
  state.signIn.mockResolvedValue({ data: { user, session: {} }, error: null });
  state.getUser.mockResolvedValue({ data: { user }, error: null });
  state.signOut.mockResolvedValue({ error: null });
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("Password login and staff authorisation", () => {
  it.each(["admin", "super_admin"] as const)("loads %s from the protected role table and preserves the password", async (role) => {
    state.staff!.role = role;
    expect(await authenticate(request, { ...body, email: "  STAFF@EXAMPLE.COM  " })).toEqual({ redirect: "/admin" });
    expect(state.signIn).toHaveBeenCalledWith({ email: "staff@example.com", password: body.password });
    expect(state.query.mock.calls.filter(([table]) => table === "staff_members")).toHaveLength(1);
  });
  it("requires first-use password change before operational access", async () => {
    state.staff!.must_change_password = true;
    expect(await authenticate(request, body)).toEqual({ redirect: "/admin/change-password" });
  });
  it.each([null, { role: "admin" as const, must_change_password: false, disabled_at: "2026-01-01" }])("denies non-staff or disabled staff after valid authentication", async (staff) => {
    state.staff = staff;
    const result = await failure();
    expect(result.status).toBe(403);
    expect(result.details.code).toBe("STAFF_ACCESS_REQUIRED");
    expect(state.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("reports an actual provider credential rejection without looking up roles", async () => {
    state.signIn.mockResolvedValue({ data: {}, error: { code: "invalid_credentials", status: 400 } });
    expect(await failure()).toMatchObject({ status: 401, details: { code: "INVALID_CREDENTIALS" } });
    expect(state.query).not.toHaveBeenCalled();
  });
  it.each([
    ["email_not_confirmed", 400, 403, "EMAIL_NOT_CONFIRMED"],
    ["user_banned", 403, 403, "ACCOUNT_DISABLED"],
    ["over_request_rate_limit", 429, 429, "RATE_LIMIT"],
  ])("distinguishes provider rejection %s", async (code, status, expectedStatus, expectedCode) => {
    state.signIn.mockResolvedValue({ data: {}, error: { code, status } });
    expect(await failure()).toMatchObject({ status: expectedStatus, details: { code: expectedCode } });
  });
  it("reports provider outages without blaming a password or exposing diagnostics", async () => {
    state.signIn.mockResolvedValue({ data: {}, error: { code: "unexpected_failure", status: 500, message: "sensitive password and session token" } });
    const result = await failure();
    expect(result).toMatchObject({ status: 503, details: { code: "AUTH_UNAVAILABLE" } });
    expect(result.error).not.toMatch(/password/i);
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/sensitive|password-with-spaces|staff@example.com/);
    expect(console.error).toHaveBeenCalledWith("Rose authentication unavailable", expect.objectContaining({ stage: "password", code: "unexpected_failure", reference: result.details.reference }));
  });
  it.each(["profile", "staff-role"])("does not turn a %s database failure into invalid credentials or permission denial", async (stage) => {
    if (stage === "profile") state.profileError = { code: "PGRST205", message: "private schema" };
    else state.staffError = { code: "42P01", message: "private schema" };
    const result = await failure();
    expect(result.status).toBe(503);
    expect(result.error).not.toMatch(/password|staff access|private schema/);
    expect(console.error).toHaveBeenCalledWith("Rose authentication unavailable", expect.objectContaining({ stage }));
  });
  it("does not return a successful redirect if the newly issued session is unavailable", async () => {
    state.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthSessionMissingError" } });
    expect(await failure()).toMatchObject({ status: 503 });
  });
  it("distinguishes an expired session from an unavailable provider", async () => {
    state.getUser.mockResolvedValue({ data: { user: null }, error: { code: "refresh_token_not_found" } });
    expect(await getSession()).toBeNull();
    state.getUser.mockResolvedValue({ data: { user: null }, error: { status: 503, code: "unexpected_failure" } });
    await expect(getSession()).rejects.toMatchObject({ status: 503 });
  });
  it("explains local-only accounts on a hosted project without sending their password to it", async () => {
    expect(await failure({ ...body, email: "superadmin@rose.test" })).toMatchObject({ status: 400, details: { code: "LOCAL_ACCOUNT_ONLY" } });
    expect(state.signIn).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54331");
    expect(await authenticate(request, { ...body, email: "superadmin@rose.test" })).toEqual({ redirect: "/admin" });
  });
});

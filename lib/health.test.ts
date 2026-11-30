import { afterEach, describe, expect, it, vi } from "vitest";
const query = vi.hoisted(() => ({ result: { error: null as unknown }, missingTable: "" }));
vi.mock("./server/supabase", () => ({
  supabaseAdmin: () => ({
    from: (table: string) => ({ select: () => ({ limit: () => ({ abortSignal: async () =>
      table === query.missingTable ? { error: { code: "PGRST205" } } : query.result,
    }) }) }),
  }),
}));
import { productionReady } from "./server/health";

afterEach(() => { vi.unstubAllEnvs(); query.result = { error: null }; query.missingTable = ""; });

function configured() {
  vi.stubEnv("APP_MODE", "connected");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-public-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-private-key");
  vi.stubEnv("APP_SECRET", "test-secret-for-readiness-only-123456789");
}

describe("Production readiness", () => {
  it("rejects missing configuration and fictional demo mode", async () => {
    configured();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await productionReady()).toBe(false);
    configured();
    vi.stubEnv("APP_MODE", "demo");
    expect(await productionReady()).toBe(false);
  });
  it("requires a successful database read", async () => {
    configured();
    expect(await productionReady()).toBe(true);
    query.result = { error: { message: "private database failure" } };
    expect(await productionReady()).toBe(false);
  });
  it("rejects a reachable database missing required admin migrations", async () => {
    configured();
    query.missingTable = "staff_alert_reads";
    expect(await productionReady()).toBe(false);
  });
  it.each(["terms_versions", "terms_acceptances"])("rejects an unapplied Terms migration (%s)", async (table) => {
    configured();
    query.missingTable = table;
    expect(await productionReady()).toBe(false);
  });
});

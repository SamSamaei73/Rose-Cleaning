import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ update: vi.fn(), lessThan: vi.fn(), historyBefore: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("./server/auth", () => ({
  getSession: async () => ({ user: { id: "staff" }, role: "admin" }),
  requireSession: vi.fn(),
}));
vi.mock("./server/config", () => ({ isDemo: () => false, siteUrl: () => "https://rosecleaning.uk" }));
vi.mock("./server/email", () => ({ dispatchNotifications: vi.fn() }));
vi.mock("./server/http", async original => ({ ...await original<typeof import("./server/http")>(), rateLimit: vi.fn() }));
vi.mock("./server/supabase", () => ({ supabaseAdmin: () => ({
  from: (table: string) => table === "support_messages" ? {
    select: () => ({ eq: () => ({ order: () => ({ limit: () => ({ lt: state.historyBefore }) }) }) }),
  } : ({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "conversation" }, error: null }) }) }),
    update: (value: unknown) => {
      state.update(value);
      return { eq: () => ({ lt: state.lessThan }) };
    },
  }),
}) }));
import { supportGet, supportPost } from "./server/support";

const request = new Request("https://rosecleaning.uk/api/support");
const path = "support/01234567-89ab-4cde-8f01-234567890abc/read";
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-29T12:00:00.000Z"));
  state.lessThan.mockResolvedValue({ error: null });
  state.historyBefore.mockResolvedValue({ data: [], error: null });
});

describe("Support history", () => {
  it("accepts the exact Postgres timestamp when loading earlier messages", async () => {
    const before = "2026-11-29T11:59:59.123456+00:00";
    const request = new Request(`https://rosecleaning.uk/api/support?before=${encodeURIComponent(before)}`);
    expect((await supportGet(request, path.replace("/read", ""))).messages).toEqual([]);
    expect(state.historyBefore).toHaveBeenCalledWith("created_at", before);
  });
  it("rejects an ambiguous history cursor", async () => {
    const request = new Request("https://rosecleaning.uk/api/support?before=2026-11-29T11:59:59");
    await expect(supportGet(request, path.replace("/read", ""))).rejects.toThrow();
    expect(state.historyBefore).not.toHaveBeenCalled();
  });
});
afterEach(() => vi.useRealTimers());

describe("Support read receipts", () => {
  it.each([
    "2026-11-29T11:59:59.123456+00:00",
    "2026-11-29T13:00:00.123456+02:00",
    "2026-11-29T10:00:00.123456Z",
  ])("accepts the provider timestamp %s without losing precision", async at => {
    expect(await supportPost(request, path, { at })).toEqual({ message: "Read." });
    expect(state.update).toHaveBeenCalledWith({ staff_read_at: at });
    expect(state.lessThan).toHaveBeenCalledWith("staff_read_at", at);
  });
  it("caps future instants even when an offset sorts before UTC text", async () => {
    await supportPost(request, path, { at: "2026-11-29T11:30:00-01:00" });
    expect(state.update).toHaveBeenCalledWith({ staff_read_at: "2026-11-29T12:00:00.000Z" });
  });
  it.each(["not a timestamp", "2026-11-29T11:00:00"])("rejects an invalid or ambiguous timestamp %s", async at => {
    await expect(supportPost(request, path, { at })).rejects.toThrow();
    expect(state.update).not.toHaveBeenCalled();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { loadCredits } from "../src/services/credits";

const pass = {
  remaining: "3.82",
  resets_at: "2027-01-01T00:00:00.000Z",
  window: { used: "0.32", limit: "1.00", resets_at: "2026-12-29T12:48:00.000Z" },
};
const response = { balance: "95.50", total_used: "24.50", token_pass: pass };

function setup() {
  vi.useFakeTimers({ now: new Date("2026-12-29T12:00:00Z") });
  const store = new Map<string, string>();
  const cache = { get: store.get.bind(store), set: store.set.bind(store), remove: store.delete.bind(store) };
  const fetch = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => Response.json(response));
  return { store, options: { apiKey: "test-key", cache, fetch } };
}

afterEach(() => vi.useRealTimers());

describe("AI Gateway credits", () => {
  it("reads both balances in one authenticated request without retaining the API key", async () => {
    const { options, store } = setup();
    const data = await loadCredits(options);
    expect(options.fetch).toHaveBeenCalledExactlyOnceWith(
      "https://ai-gateway.vercel.sh/v1/credits",
      expect.objectContaining({ headers: { Authorization: "Bearer test-key" } }),
    );
    expect(data).toEqual({
      gateway: { balanceUSD: 95.5, lifetimeSpendUSD: 24.5 },
      tokenPass: {
        remainingUSD: 3.82,
        monthlyLimitUSD: 5,
        monthlyRemainingPercent: 76.4,
        resetsAt: pass.resets_at,
        fiveHourWindow: { limitUSD: 1, usedUSD: 0.32, remainingPercent: 68, resetsAt: pass.window.resets_at },
      },
      isStale: false,
      asOf: expect.any(String),
    });
    expect(JSON.stringify([...store])).not.toContain(options.apiKey);
  });

  it("uses the explicit monthly grant even when no five-hour window is active", async () => {
    const { options } = setup();
    const token_pass = { ...pass, granted: "20", remaining: "17.40", window: null };
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass }));
    expect((await loadCredits(options)).tokenPass).toMatchObject({
      remainingUSD: 17.4, monthlyLimitUSD: 20, monthlyRemainingPercent: 87, fiveHourWindow: null,
    });
  });

  it("uses fresh Token Pass usage from a 402 instead of a cached reading", async () => {
    const { options } = setup();
    await loadCredits(options);
    const body = { ...response, balance: "0", token_pass: { ...pass, remaining: "2.50" } };
    options.fetch.mockResolvedValueOnce(Response.json(body, { status: 402 }));

    const current = await loadCredits(options, true);
    expect(current).toMatchObject({
      gateway: { balanceUSD: 0, lifetimeSpendUSD: 24.5 },
      tokenPass: { monthlyRemainingPercent: 50, fiveHourWindow: { remainingPercent: 68 } },
      isStale: false,
    });
    expect(await loadCredits(options)).toEqual(current);
    expect(options.fetch).toHaveBeenCalledTimes(2);
  });

  it("does not invent Gateway amounts for a 402 with only Token Pass data", async () => {
    const { options } = setup();
    options.fetch.mockResolvedValueOnce(Response.json({ token_pass: pass }, { status: 402 }));
    expect(await loadCredits(options)).toMatchObject({
      gateway: { balanceUSD: null, lifetimeSpendUSD: null },
      tokenPass: { monthlyRemainingPercent: 76.4 },
      isStale: false,
    });
  });

  it("keeps the existing failure and cache behavior for a 402 without usable Token Pass data", async () => {
    const { options, store } = setup();
    options.fetch.mockResolvedValueOnce(new Response("private", { status: 402 }));
    await expect(loadCredits(options)).rejects.toThrow("AI Gateway returned HTTP 402.");
    expect(store.size).toBe(0);
    const saved = await loadCredits(options);
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: null }, { status: 402 }));
    expect(await loadCredits(options, true)).toEqual({ ...saved, isStale: true });
    expect(await loadCredits(options)).toEqual(saved);
  });

  it("accepts numeric and decimal string amounts in the same response", async () => {
    const { options } = setup();
    const token_pass = { ...pass, granted: 5, remaining: 0, window: { ...pass.window, limit: 1, used: 1.25 } };
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, total_used: 24.5, token_pass }));
    expect(await loadCredits(options)).toMatchObject({
      gateway: { balanceUSD: 95.5, lifetimeSpendUSD: 24.5 },
      tokenPass: { monthlyLimitUSD: 5, monthlyRemainingPercent: 0, fiveHourWindow: { remainingPercent: 0 } },
    });
  });

  it.each([false, "", " ", "1.2.3", -1])("rejects invalid window usage %j", async (used) => {
    const { options } = setup();
    const token_pass = { ...pass, window: { ...pass.window, used } };
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass }));
    await expect(loadCredits(options)).rejects.toThrow("invalid credit balance");
  });

  it("prefers the reported grant and keeps sub-percent five-hour usage visible in details", async () => {
    const { options } = setup();
    const token_pass = {
      ...pass, granted: "4", remaining: "3.80", window: { ...pass.window, used: "0.00108" },
    };
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass }));
    expect((await loadCredits(options)).tokenPass).toMatchObject({
      monthlyLimitUSD: 4, monthlyRemainingPercent: 95, fiveHourWindow: { remainingPercent: 99.89 },
    });
  });

  it("reports monthly and window percentages independently, preserving an unknown monthly balance", async () => {
    const { options } = setup();
    for (const [remaining, expected] of [["4.86", 97.2], ["4.8589", 97.18], ["0", 0], [null, null]] as const) {
      options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: { ...pass, remaining } }));
      expect((await loadCredits(options, true)).tokenPass).toMatchObject({
        monthlyRemainingPercent: expected, fiveHourWindow: { remainingPercent: 68 },
      });
    }
  });

  it("shares readings between entry points, scopes them by key and supports forced and timed refresh", async () => {
    const { options } = setup();
    const first = await loadCredits(options);
    expect(await loadCredits(options)).toEqual(first);
    expect(options.fetch).toHaveBeenCalledTimes(1);
    await loadCredits({ ...options, apiKey: "other" });
    expect(options.fetch).toHaveBeenCalledTimes(2);
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, balance: "14" }));
    await loadCredits(options, true);
    expect((await loadCredits(options)).gateway.balanceUSD).toBe(14);
    expect(options.fetch).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(5 * 60_000);
    await loadCredits(options);
    expect(options.fetch).toHaveBeenCalledTimes(4);
  });

  const reset = "2026-12-29T12:01:00Z";
  it.each([
    ["monthly", { ...pass, resets_at: reset, window: null }],
    ["five-hour", { ...pass, window: { ...pass.window, resets_at: reset } }],
  ] as const)("refreshes at the %s reset even within the five-minute cache lifetime", async (_, token_pass) => {
    const { options } = setup();
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass }));
    const saved = await loadCredits(options);

    vi.advanceTimersByTime(59_999);
    expect(await loadCredits(options)).toEqual(saved);
    expect(options.fetch).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect((await loadCredits(options)).tokenPass).toMatchObject({
      resetsAt: pass.resets_at, fiveHourWindow: { resetsAt: pass.window.resets_at },
    });
    expect(options.fetch).toHaveBeenCalledTimes(2);
  });

  it("marks pre-reset usage stale when the automatic refresh fails", async () => {
    const { options } = setup();
    vi.setSystemTime(new Date("2026-12-29T12:47:00Z"));
    const saved = await loadCredits(options);
    vi.advanceTimersByTime(61_000);
    options.fetch.mockRejectedValueOnce(new Error("offline"));
    expect(await loadCredits(options)).toEqual({ ...saved, isStale: true });
  });

  it("distinguishes no subscription, unavailable balance, and zero credit", async () => {
    const { options } = setup();
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: null }));
    await loadCredits(options);
    expect((await loadCredits(options)).tokenPass).toBeNull();
    expect(options.fetch).toHaveBeenCalledTimes(1);
    for (const remaining of [null, "0"]) {
      options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: { ...pass, remaining, window: null } }));
      expect((await loadCredits(options, true)).tokenPass).toEqual({
        remainingUSD: remaining === null ? null : 0,
        monthlyLimitUSD: null,
        monthlyRemainingPercent: null,
        resetsAt: pass.resets_at,
        fiveHourWindow: null,
      });
    }
  });

  it("handles an unopened window and an exhausted window", async () => {
    const { options } = setup();
    const window = { ...pass.window, used: "0", resets_at: null };
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: { ...pass, window } }));
    await loadCredits(options);
    expect((await loadCredits(options)).tokenPass?.fiveHourWindow).toMatchObject({ remainingPercent: 100, resetsAt: null });
    expect(options.fetch).toHaveBeenCalledTimes(1);
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, token_pass: { ...pass, window: { ...pass.window, used: "1" } } }));
    expect((await loadCredits(options, true)).tokenPass?.fiveHourWindow?.remainingPercent).toBe(0);
  });

  it("marks an offline reading stale and replaces it after a successful refresh", async () => {
    const { options } = setup();
    const saved = await loadCredits(options);
    options.fetch.mockRejectedValueOnce(new Error("offline"));
    expect(await loadCredits(options, true)).toEqual({ ...saved, isStale: true });
    expect((await loadCredits(options, true)).isStale).toBe(false);
  });

  it.each([401, 403])("discards the cached balance when access is denied (%i)", async (status) => {
    const { options, store } = setup();
    await loadCredits(options);
    options.fetch.mockResolvedValueOnce(new Response(null, { status }));
    await expect(loadCredits(options, true)).rejects.toThrow("team access");
    expect(store.size).toBe(0);
  });

  it("shows actionable failures without exposing response bodies", async () => {
    const { options, store } = setup();
    await expect(loadCredits({ ...options, apiKey: "" })).rejects.toThrow("API key");
    expect(options.fetch).not.toHaveBeenCalled();
    options.fetch.mockResolvedValueOnce(new Response("private", { status: 429 }));
    await expect(loadCredits(options)).rejects.toThrow("AI Gateway returned HTTP 429.");
    options.fetch.mockResolvedValueOnce(Response.json({ ...response, balance: "" }));
    await expect(loadCredits(options)).rejects.toThrow("invalid credit balance");
    expect(store.size).toBe(0);
  });
});

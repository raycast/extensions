import { describe, expect, it } from "vitest";
import {
  loadAccountSummary,
  loadAllAccounts,
  isAccountEntries,
  splitAccountTargets,
  type AccountEntry,
} from "@src/lib/widgets/all-accounts";
import type { WidgetTarget } from "@src/lib/widgets/target";
import { NOW, charge, listEndpoint } from "@src/lib/widgets/fixtures";

const target = (profileId: string): WidgetTarget => ({
  profileId,
  profileName: profileId.toUpperCase(),
  environment: "live",
  apiKey: `placeholder-${profileId}`,
  scope: `${profileId}:live:fp`,
  label: `${profileId.toUpperCase()} · Live`,
  shortLabel: `Live · ${profileId.toUpperCase()}`,
});
const summary = {
  gross: [{ currency: "usd", amount: 100 }],
  grossTruncated: false,
  period: "today" as const,
  since: 0,
  available: [],
};

describe("loadAllAccounts", () => {
  it("loads accounts independently: one failure doesn't hide the others", async () => {
    const entries = await loadAllAccounts(
      [target("a"), target("b"), target("c")],
      async (t) => {
        if (t.profileId === "b") throw Object.assign(new Error("Invalid API Key"), { statusCode: 401 });
        return summary;
      },
      { now: 1000 },
    );
    expect(entries.map((e) => e.result.ok)).toEqual([true, false, true]);
    expect(entries[1].result).toEqual({ ok: false, errorKind: "auth" });
    expect(entries[0].result).toMatchObject({ ok: true, updatedAt: 1000 });
  });

  it("keeps an account's last data after a network error, marked stale", async () => {
    const previous: AccountEntry[] = [
      { profileId: "a", profileName: "A", scope: "a:live:fp", result: { ok: true, ...summary, updatedAt: 500 } },
    ];
    const entries = await loadAllAccounts(
      [target("a")],
      async () => Promise.reject(Object.assign(new Error("offline"), { type: "StripeConnectionError" })),
      { now: 1000, previous },
    );
    expect(entries[0]).toMatchObject({ stale: true, result: { ok: true, updatedAt: 500 } });
  });

  it("does not keep data after the key was rejected, or for another key", async () => {
    const previous: AccountEntry[] = [
      { profileId: "a", profileName: "A", scope: "a:live:OLD", result: { ok: true, ...summary, updatedAt: 500 } },
    ];
    const offline = await loadAllAccounts([target("a")], async () => Promise.reject(new TypeError("fetch failed")), {
      now: 1000,
      previous,
    });
    expect(offline[0].result).toEqual({ ok: false, errorKind: "network" });

    const sameScope: AccountEntry[] = [{ ...previous[0], scope: "a:live:fp" }];
    const rejected = await loadAllAccounts(
      [target("a")],
      async () => Promise.reject(Object.assign(new Error("Invalid API Key"), { statusCode: 401 })),
      { now: 1000, previous: sameScope },
    );
    expect(rejected[0].result).toEqual({ ok: false, errorKind: "auth" });
  });
});

describe("splitAccountTargets", () => {
  it("loads the first that fit and counts the rest", () => {
    expect(splitAccountTargets([1, 2, 3], 11)).toEqual({ load: [1, 2, 3], notLoaded: 0 });
    const many = Array.from({ length: 15 }, (_, i) => i);
    expect(splitAccountTargets(many, 11)).toEqual({ load: many.slice(0, 11), notLoaded: 4 });
  });
});

describe("loadAccountSummary", () => {
  it("returns the period's gross and the non-zero available balance in the default currency order", async () => {
    const result = await loadAccountSummary(
      {
        charges: listEndpoint([charge({ amount: 4900, currency: "chf" }), charge({ amount: 150000, currency: "usd" })]),
        refunds: listEndpoint([]),
        accounts: { retrieveCurrent: async () => ({ default_currency: "chf" }) },
        balance: {
          retrieve: async () => ({
            available: [
              { amount: 4567820, currency: "usd", source_types: {} },
              { amount: 1284550, currency: "chf", source_types: {} },
              { amount: 0, currency: "eur", source_types: {} },
            ],
            pending: [],
          }),
        },
      },
      NOW,
      "week",
      "Europe/Zurich",
    );
    expect(result.gross.map((g) => g.currency)).toEqual(["chf", "usd"]);
    expect(result).toMatchObject({ period: "week", since: Date.UTC(2026, 11, 6, 23) / 1000 });
    expect(result.available).toEqual([
      { currency: "chf", amount: 1284550 },
      { currency: "usd", amount: 4567820 },
    ]);
  });
});

describe("isAccountEntries", () => {
  it("accepts entries and rejects other widgets' data", () => {
    const entries: AccountEntry[] = [
      { profileId: "a", profileName: "A", scope: "a", result: { ok: false, errorKind: "network" } },
      {
        profileId: "b",
        profileName: "B",
        scope: "b",
        result: {
          ok: true,
          gross: [],
          grossTruncated: false,
          period: "month",
          since: 0,
          available: [{ currency: "usd", amount: 1 }],
          updatedAt: 1,
        },
      },
    ];
    expect(isAccountEntries(entries)).toBe(true);
    // Cached by a build without periods: dropped.
    const withoutPeriod: Record<string, unknown> = { ...entries[1].result };
    delete withoutPeriod.period;
    expect(isAccountEntries([{ ...entries[1], result: withoutPeriod }])).toBe(false);
    expect(isAccountEntries([{ id: "dp_1", kind: "dispute", title: "x", tooltip: "", tone: "red", path: "" }])).toBe(
      false,
    );
    expect(isAccountEntries({ gross: [] })).toBe(false);
  });
});

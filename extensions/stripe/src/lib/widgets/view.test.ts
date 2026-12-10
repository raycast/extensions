import { describe, expect, it } from "vitest";
import { allAccountsStats, balanceStats, formatStatAmount, todayStats } from "@src/lib/widgets/view";
import type { AccountEntry } from "@src/lib/widgets/all-accounts";
import type { BalanceSummary } from "@src/lib/widgets/balance";
import type { TodaySummary } from "@src/lib/widgets/today";

const plain = (s: string) => s.replace(/\s/g, " ");

describe("formatStatAmount", () => {
  it("is exact when short, compact when long", () => {
    expect(plain(formatStatAmount(4900, "chf"))).toBe("CHF 49.00");
    expect(formatStatAmount(150000, "usd")).toBe("$1,500.00");
    expect(formatStatAmount(4567820, "usd")).toBe("$45.7K");
    expect(formatStatAmount(1250000, "jpy")).toBe("¥1.3M");
    expect(plain(formatStatAmount(12990, "chf"))).toBe("CHF 129.90");
    expect(plain(formatStatAmount(-12000, "eur"))).toBe("-€120.00");
  });
});

const acme = { environment: "live" as const, profileName: "Acme GmbH" };
const total = (currency: string, amount: number, count = 1) => ({ currency, amount, count });
const today = (overrides: Partial<TodaySummary> = {}): TodaySummary => ({
  gross: [],
  succeeded: 0,
  failed: 0,
  refunded: [],
  chargesTruncated: false,
  refundsTruncated: false,
  since: 0,
  ...overrides,
});

describe("todayStats", () => {
  it("gives each currency its own gross stat, the first titled with environment then account", () => {
    const stats = todayStats(
      today({ gross: [total("chf", 4900), total("usd", 150000)], succeeded: 2, failed: 1, defaultCurrency: "chf" }),
      acme,
    );
    expect(stats.map((s) => [s.id, s.title, plain(s.value)])).toEqual([
      ["gross-chf", "Live · Acme GmbH", "CHF 49.00"],
      ["gross-usd", "Gross USD", "$1,500.00"],
      ["succeeded", "Successful", "2"],
      ["failed", "Failed", "1"],
      ["refunded", "Refunded", "0"],
    ]);
    expect(plain(stats[0].detail)).toBe(
      "Gross volume today (captured payments): CHF 49.00 · Default currency (CHF) first, then by most payments; currencies are not converted",
    );
    expect(stats.every((s) => !s.stale)).toBe(true);
  });

  it("never claims a largest currency without a default one", () => {
    const stats = todayStats(today({ gross: [total("eur", 100, 3), total("usd", 150000, 1)] }), acme);
    expect(stats[0].detail).toContain("Currencies by most payments, not converted");
    expect(stats[0].detail).not.toMatch(/largest/i);
  });

  it("sums up a third currency and more in Other Currencies", () => {
    const stats = todayStats(
      today({ gross: [total("chf", 4900), total("usd", 100), total("eur", 200), total("jpy", 980)] }),
      acme,
    );
    expect(stats.slice(0, 3).map((s) => [s.title, plain(s.value)])).toEqual([
      ["Live · Acme GmbH", "CHF 49.00"],
      ["Gross USD", "$1.00"],
      ["Other Currencies", "+2"],
    ]);
    expect(plain(stats[2].detail)).toBe("Gross volume today (captured payments): €2.00 · ¥980");
    // Exactly three currencies: the third gets its own stat rather than "+1".
    const three = todayStats(today({ gross: [total("chf", 1), total("usd", 1), total("eur", 1)] }), acme);
    expect(three.slice(0, 3).map((s) => s.title)).toEqual(["Live · Acme GmbH", "Gross USD", "Gross EUR"]);
  });

  it("shows lower bounds with + on gross and counts when charges hit the cap, and on refunds separately", () => {
    const stats = todayStats(
      today({
        gross: [total("usd", 150000)],
        succeeded: 1000,
        failed: 5,
        refunded: [total("usd", 500)],
        chargesTruncated: true,
      }),
      { environment: "test", profileName: "Acme GmbH" },
    );
    expect(stats.map((s) => [s.title, plain(s.value)])).toEqual([
      ["Test · Acme GmbH", "$1,500.00+"],
      ["Successful", "1,000+"],
      ["Failed", "5+"],
      ["Refunded", "$5.00"],
    ]);
    expect(stats[0].detail).toContain("(at least)");
    const refunds = todayStats(today({ refunded: [total("usd", 500)], refundsTruncated: true }), acme);
    expect(refunds.find((s) => s.id === "refunded")?.value).toBe("$5.00+");
    expect(refunds.find((s) => s.id === "succeeded")?.value).toBe("0");
  });

  it("labels numbers from an earlier day and marks them stale", () => {
    const stats = todayStats(today({ gross: [total("usd", 100)], succeeded: 1 }), acme, "Yesterday");
    expect(stats.map((s) => s.title)).toEqual([
      "Live · Yesterday · Acme GmbH",
      "Successful Yesterday",
      "Failed Yesterday",
      "Refunded Yesterday",
    ]);
    expect(stats.every((s) => s.stale)).toBe(true);
    expect(stats[0].detail).toMatch(/^Yesterday's numbers: today's haven't loaded yet · Gross volume Yesterday/);
  });
});

describe("balanceStats", () => {
  const summary: BalanceSummary = {
    currencies: [
      { currency: "chf", available: 1284550, pending: 129900 },
      { currency: "usd", available: 4567820, pending: 150000 },
    ],
    currencyCount: 2,
    nextPayout: { id: "po_1", amount: 2500000, currency: "usd", arrivalDate: 1_797_000_000, status: "in_transit" },
    defaultCurrency: "chf",
  };

  it("leads with available per currency and the next payout, then pending", () => {
    const stats = balanceStats(summary, acme, 12);
    expect(stats.map((s) => s.id)).toEqual([
      "available-chf",
      "available-usd",
      "next-payout",
      "pending-chf",
      "pending-usd",
    ]);
    expect(stats[0].title).toBe("Live · Acme GmbH");
    expect(stats[1].title).toBe("Available USD");
    expect(plain(stats[0].value)).toBe("CHF 12.8K");
    expect(plain(stats[0].detail)).toBe(
      "Available balance: CHF 12,845.50 · Default currency (CHF) first, then by currency code; currencies are not converted",
    );
    expect(stats[2].value).toBe("$25K");
    expect(stats[2].link).toEqual({ dashboardPath: "payouts/po_1", title: "Open Payout" });
  });

  it("sums up further currencies, counting those beyond the cached ones, and lists them after", () => {
    const many: BalanceSummary = {
      currencies: ["chf", "eur", "jpy", "usd"].map((currency) => ({ currency, available: 100, pending: 0 })),
      currencyCount: 6,
    };
    const stats = balanceStats(many, acme, 12);
    expect(stats.slice(0, 4).map((s) => [s.title, s.value])).toEqual([
      ["Live · Acme GmbH", expect.any(String)],
      ["Available EUR", "€1.00"],
      ["Other Currencies", "+4"],
      ["Next Payout", "None"],
    ]);
    expect(stats.map((s) => s.id)).toContain("available-jpy");
    expect(stats[0].detail).toContain("Currencies by currency code, not converted");
  });

  it("says when no payout is coming and respects the cap", () => {
    const stats = balanceStats({ ...summary, nextPayout: undefined }, acme, 4);
    expect(stats).toHaveLength(4);
    expect(stats[2]).toMatchObject({ title: "Next Payout", value: "None" });
  });
});

describe("allAccountsStats", () => {
  const entry = (id: string, ok = true, currencies = ["usd"]): AccountEntry => ({
    profileId: id,
    profileName: id,
    scope: id,
    result: ok
      ? {
          ok: true,
          gross: [{ currency: "usd", amount: 150000 }],
          grossTruncated: false,
          available: currencies.map((currency) => ({ currency, amount: 4567820 })),
          updatedAt: 1,
        }
      : { ok: false, errorKind: "auth" },
  });
  const options = { maxItems: 12, notLoaded: 0, withoutKey: 0 };

  it("shows each account with environment and balance, failures first behind a summary", () => {
    const stats = allAccountsStats([entry("Acme"), entry("Side", false)], "live", options);
    expect(stats.map((s) => [s.title, s.value])).toEqual([
      ["Live · 1 Error", "1 of 2"],
      ["Live · Side · Key rejected", "Error"],
      ["Live · Acme · $1.5K today", "$45.7K"],
    ]);
  });

  it("needs no summary for a few healthy accounts", () => {
    const stats = allAccountsStats([entry("Acme"), entry("Side")], "live", options);
    expect(stats.map((s) => s.id)).toEqual(["Acme", "Side"]);
  });

  it("notes other currencies in the title, after the account", () => {
    const stats = allAccountsStats([entry("Acme", true, ["chf", "usd", "eur"])], "live", options);
    expect(stats[0].title).toBe("Live · Acme · +2 cur. · $1.5K today");
    expect(stats[0].detail).toContain("3 currencies, not converted");
  });

  it("counts accounts without a key and accounts not loaded in the summary", () => {
    const entries = Array.from({ length: 11 }, (_, i) => entry(`P${i}`));
    const stats = allAccountsStats(entries, "test", { maxItems: 12, notLoaded: 4, withoutKey: 2 });
    expect(stats).toHaveLength(12);
    expect(stats[0]).toMatchObject({ id: "summary", title: "Test · 4 Not Shown · 2 No Key", value: "11 of 17" });
    expect(stats[0].detail).toContain("2 accounts without a Test key");
  });

  it("adds a summary when there are more accounts than a narrow card shows", () => {
    const stats = allAccountsStats(
      Array.from({ length: 5 }, (_, i) => entry(`P${i}`)),
      "live",
      options,
    );
    expect(stats[0]).toMatchObject({ title: "Live Accounts", value: "5" });
  });
});

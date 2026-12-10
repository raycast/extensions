import { describe, expect, it } from "vitest";
import { allAccountsStats, balanceStats, formatStatAmount, todayStats } from "@src/lib/widgets/view";
import type { AccountEntry } from "@src/lib/widgets/all-accounts";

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

describe("todayStats", () => {
  it("titles the headline with the account and notes other currencies", () => {
    const stats = todayStats(
      {
        gross: [
          { currency: "chf", amount: 4900 },
          { currency: "usd", amount: 150000 },
        ],
        succeeded: 2,
        failed: 1,
        refunded: [],
        truncated: false,
        since: 0,
      },
      "Live · Acme GmbH",
    );
    expect(stats.map((s) => [s.id, s.title, plain(s.value)])).toEqual([
      ["gross", "Live · Acme GmbH · +1 currency", "CHF 49.00"],
      ["succeeded", "Successful", "2"],
      ["refunded", "Refunded", "0"],
      ["failed", "Failed", "1"],
    ]);
    expect(plain(stats[0].detail)).toBe("Gross volume today (succeeded charges): CHF 49.00 · $1,500.00");
  });

  it("marks counts as lower bounds when truncated", () => {
    const stats = todayStats(
      { gross: [], succeeded: 300, failed: 5, refunded: [], truncated: true, since: 0 },
      "Test · Acme GmbH",
    );
    expect(stats[0].title).toBe("Test · Acme GmbH");
    expect(stats[1].value).toBe("300+");
  });
});

describe("balanceStats", () => {
  const summary = {
    currencies: [
      { currency: "chf", available: 1284550, pending: 129900 },
      { currency: "usd", available: 4567820, pending: 150000 },
    ],
    currencyCount: 2,
    nextPayout: { id: "po_1", amount: 2500000, currency: "usd", arrivalDate: 1_797_000_000, status: "in_transit" },
  };

  it("leads with available, pending and the next payout, then other currencies", () => {
    const stats = balanceStats(summary, "Live · Acme GmbH", 12);
    expect(stats.map((s) => s.id)).toEqual([
      "available-chf",
      "pending-chf",
      "next-payout",
      "available-usd",
      "pending-usd",
    ]);
    expect(stats[0].title).toBe("Live · Acme GmbH · +1 currency");
    expect(plain(stats[0].value)).toBe("CHF 12.8K");
    expect(plain(stats[0].detail)).toBe("Available balance: CHF 12,845.50");
    expect(stats[2].value).toBe("$25K");
    expect(stats[2].link).toEqual({ dashboardPath: "payouts/po_1", title: "Open Payout" });
  });

  it("says when no payout is coming and respects the cap", () => {
    const stats = balanceStats({ ...summary, nextPayout: undefined }, "X · Live", 4);
    expect(stats).toHaveLength(4);
    expect(stats[2]).toMatchObject({ title: "Next Payout", value: "None" });
  });
});

describe("allAccountsStats", () => {
  const entry = (id: string, ok = true): AccountEntry => ({
    profileId: id,
    profileName: id,
    scope: id,
    result: ok
      ? {
          ok: true,
          gross: [{ currency: "usd", amount: 150000 }],
          grossTruncated: false,
          available: [{ currency: "usd", amount: 4567820 }],
          updatedAt: 1,
        }
      : { ok: false, errorKind: "auth" },
  });

  it("shows each account with environment and balance, and Error for failures", () => {
    const stats = allAccountsStats([entry("Acme"), entry("Side", false)], "live", { maxItems: 12, notLoaded: 0 });
    expect(stats[0]).toMatchObject({ title: "Live · Acme · $1.5K today", value: "$45.7K" });
    expect(stats[1]).toMatchObject({ title: "Live · Side · Key rejected", value: "Error" });
  });

  it("ends with how many more accounts there are", () => {
    const entries = Array.from({ length: 11 }, (_, i) => entry(`P${i}`));
    const stats = allAccountsStats(entries, "test", { maxItems: 12, notLoaded: 4 });
    expect(stats).toHaveLength(12);
    expect(stats[11]).toMatchObject({ value: "+4", title: "More Test Accounts" });
  });
});

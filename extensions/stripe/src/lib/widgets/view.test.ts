import { describe, expect, it } from "vitest";
import { allAccountsStats, balanceStats, formatStatAmount, volumeStats } from "@src/lib/widgets/view";
import { formatCalendarDate } from "@src/lib/widgets/payout-estimate";
import type { AccountEntry } from "@src/lib/widgets/all-accounts";
import type { BalanceSummary } from "@src/lib/widgets/balance";
import type { VolumeSummary } from "@src/lib/widgets/volume";
import { formatDayMonth, formatShortDate, type WidgetPeriod } from "@src/lib/widgets/time";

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
const today = (overrides: Partial<VolumeSummary> = {}): VolumeSummary => ({
  period: "today",
  gross: [],
  succeeded: 0,
  failed: 0,
  refunded: [],
  chargesTruncated: false,
  refundsTruncated: false,
  since: 0,
  ...overrides,
});

describe("volumeStats", () => {
  it("gives each currency its own gross stat, the first titled with environment, period, then account", () => {
    const stats = volumeStats(
      today({ gross: [total("chf", 4900), total("usd", 150000)], succeeded: 2, failed: 1, defaultCurrency: "chf" }),
      acme,
    );
    expect(stats.map((s) => [s.id, s.title, plain(s.value)])).toEqual([
      ["gross-chf", "Live · Today · Acme GmbH", "CHF 49.00"],
      ["gross-usd", "USD Gross", "$1,500.00"],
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
    const stats = volumeStats(today({ gross: [total("eur", 100, 3), total("usd", 150000, 1)] }), acme);
    expect(stats[0].detail).toContain("Currencies by most payments, not converted");
    expect(stats[0].detail).not.toMatch(/largest/i);
  });

  it("sums up a third currency and more in one Currencies stat, with an exact count", () => {
    const stats = volumeStats(
      today({ gross: [total("chf", 4900), total("usd", 100), total("eur", 200), total("jpy", 980)] }),
      acme,
    );
    expect(stats.slice(0, 3).map((s) => [s.title, plain(s.value)])).toEqual([
      ["Live · Today · Acme GmbH", "CHF 49.00"],
      ["USD Gross", "$1.00"],
      ["Currencies", "2 More"],
    ]);
    expect(plain(stats[2].detail)).toBe("Gross volume today (captured payments): €2.00 · ¥980");
    // Exactly three currencies: the third gets its own stat rather than "+1".
    const three = volumeStats(today({ gross: [total("chf", 1), total("usd", 1), total("eur", 1)] }), acme);
    expect(three.slice(0, 3).map((s) => s.title)).toEqual(["Live · Today · Acme GmbH", "USD Gross", "EUR Gross"]);
  });

  it("shows lower bounds with + on gross and counts when charges hit the cap, and on refunds separately", () => {
    const stats = volumeStats(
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
      ["Test · Today · Acme GmbH", "$1,500.00+"],
      ["Successful", "1,000+"],
      ["Failed", "5+"],
      ["Refunded", "$5.00"],
    ]);
    expect(stats[0].detail).toContain("(at least)");
    const refunds = volumeStats(today({ refunded: [total("usd", 500)], refundsTruncated: true }), acme);
    expect(refunds.find((s) => s.id === "refunded")?.value).toBe("$5.00+");
    expect(refunds.find((s) => s.id === "succeeded")?.value).toBe("0");
  });

  it("labels numbers from an earlier day and marks them stale", () => {
    const stats = volumeStats(today({ gross: [total("usd", 100)], succeeded: 1 }), acme, "Yesterday");
    expect(stats.map((s) => s.title)).toEqual([
      "Live · Yesterday · Acme GmbH",
      "Successful Yesterday",
      "Failed Yesterday",
      "Refunded Yesterday",
    ]);
    expect(stats.every((s) => s.stale)).toBe(true);
    expect(stats[0].detail).toMatch(/^Yesterday's numbers: today's haven't loaded yet · Gross volume Yesterday/);
  });

  it("says Earlier in titles for numbers older than the period before, and which period in the tooltip", () => {
    const stats = volumeStats(today({ gross: [total("usd", 100)] }), acme, "Tue 8 Dec");
    expect(stats.map((s) => s.title).slice(0, 2)).toEqual(["Live · Earlier · Acme GmbH", "Successful Earlier"]);
    expect(stats[0].detail).toMatch(/^Tue 8 Dec's numbers/);
    expect(stats.every((s) => s.stale)).toBe(true);
  });

  it("titles refunds in several currencies with how many more there are", () => {
    const stats = volumeStats(today({ refunded: [total("usd", 500), total("eur", 100), total("chf", 100)] }), acme);
    expect(stats.find((s) => s.id === "refunded")).toMatchObject({ title: "Refunded (+2)", value: "$5.00" });
  });

  it("names the week or month in the headline and the tooltips", () => {
    const week = volumeStats(today({ period: "week", gross: [total("usd", 100)], succeeded: 1 }), acme);
    expect(week.map((s) => s.title)).toEqual(["Live · Week · Acme GmbH", "Successful", "Failed", "Refunded"]);
    expect(week[0].detail).toMatch(/^Gross volume this week \(captured payments\)/);
    expect(week[1].detail).toBe("Successful payments this week");
    expect(week.every((s) => !s.stale)).toBe(true);
    const month = volumeStats(today({ period: "month", refunded: [total("usd", 500)] }), acme);
    expect(month[0].title).toBe("Live · Month · Acme GmbH");
    expect(month.find((s) => s.id === "refunded")?.detail).toBe("Refunded this month: $5.00");
  });

  it("labels numbers from last week or last month and marks them stale", () => {
    const stats = volumeStats(today({ period: "week", gross: [total("usd", 100)] }), acme, "Last Week");
    expect(stats.map((s) => s.title)).toEqual([
      "Live · Last Week · Acme GmbH",
      "Successful Last Week",
      "Failed Last Week",
      "Refunded Last Week",
    ]);
    expect(stats.every((s) => s.stale)).toBe(true);
    expect(stats[0].detail).toMatch(/^Last Week's numbers: this week's haven't loaded yet/);
    const month = volumeStats(today({ period: "month" }), acme, "Last Month");
    expect(month[0]).toMatchObject({ title: "Live · Last Month · Acme GmbH", stale: true });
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

  it("leads with available per currency and the next payout, then incoming", () => {
    const stats = balanceStats(summary, acme, 12);
    expect(stats.map((s) => s.id)).toEqual([
      "available-chf",
      "available-usd",
      "next-payout",
      "incoming-chf",
      "incoming-usd",
    ]);
    expect(stats[3].title).toBe("CHF Incoming");
    expect(plain(stats[3].value)).toBe("CHF 1.3K");
    expect(plain(stats[3].detail)).toBe("Incoming: CHF 1,299.00, not yet available for payout");
    expect(stats[0].title).toBe("Live · Acme GmbH");
    expect(stats[1].title).toBe("USD Available");
    expect(stats[2].title).toBe(`Payout ${formatDayMonth(1_797_000_000)}`);
    expect(stats[2].detail).toContain(`in transit, arrives ${formatShortDate(1_797_000_000)}`);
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
      ["EUR Available", "€1.00"],
      ["Currencies", "4 More"],
      ["Next Payout", "Unknown"],
    ]);
    expect(stats.map((s) => s.id)).toContain("available-jpy");
    expect(stats[0].detail).toContain("Currencies by currency code, not converted");
  });

  it("says when the payout schedule is unknown and respects the cap", () => {
    const stats = balanceStats({ ...summary, nextPayout: undefined, payoutEstimate: { kind: "unavailable" } }, acme, 4);
    expect(stats).toHaveLength(4);
    expect(stats[2]).toMatchObject({ title: "Next Payout", value: "Unknown" });
    expect(stats[2].detail).toMatch(/^Payout schedule unavailable/);
  });

  it("says Manual for manual payouts", () => {
    const stats = balanceStats({ ...summary, nextPayout: undefined, payoutEstimate: { kind: "manual" } }, acme, 12);
    expect(stats[2]).toMatchObject({ id: "next-payout", value: "Manual" });
    expect(stats[2].detail).toMatch(/^Manual payouts/);
  });

  it("says no payout is scheduled when the schedule has nothing to pay out", () => {
    const stats = balanceStats(
      {
        ...summary,
        nextPayout: undefined,
        payoutEstimate: { kind: "scheduled", date: "2027-01-04", amounts: [], truncated: false },
      },
      acme,
      12,
    );
    expect(stats[2]).toMatchObject({ title: "Next Payout", value: "None" });
    expect(stats[2].detail).toMatch(/^No payout scheduled/);
  });

  it("shows the expected payout per currency, default currency first, with a '+' when capped", () => {
    const date = formatCalendarDate("2027-01-04");
    const stats = balanceStats(
      {
        ...summary,
        nextPayout: undefined,
        payoutEstimate: {
          kind: "scheduled",
          date: "2027-01-04",
          amounts: [
            { currency: "chf", amount: 265590 },
            { currency: "eur", amount: 1000 },
            { currency: "jpy", amount: 500 },
            { currency: "usd", amount: 700 },
          ],
          truncated: true,
        },
      },
      acme,
      12,
    );
    expect(stats.map((s) => s.id)).toEqual([
      "available-chf",
      "available-usd",
      "next-payout",
      "next-payout-eur",
      "incoming-chf",
      "incoming-usd",
    ]);
    expect(stats[2].title).toBe(`Payout ~${date}`);
    expect(plain(stats[2].value)).toBe("CHF 2.7K+");
    expect(plain(stats[2].detail)).toBe(
      `Expected payout ${date}: CHF 2,655.90+ (at least: more incoming transactions than could be read) · Estimated from the payout schedule and balance; Stripe may differ`,
    );
    expect(plain(stats[3].detail)).toContain("Also expected: ¥500+ · $7.00+");
    expect(stats[3].link).toEqual({ dashboardPath: "payouts", title: "Open Payouts" });
  });
});

describe("allAccountsStats", () => {
  // Thu 10 Dec 2026 09:30 UTC; today started 9 Dec 23:00 UTC in Zurich.
  const now = Date.UTC(2026, 11, 10, 9, 30);
  const todayStart = Date.UTC(2026, 11, 9, 23) / 1000;
  const entry = (
    id: string,
    ok = true,
    currencies = ["usd"],
    period: WidgetPeriod = "today",
    since = todayStart,
  ): AccountEntry => ({
    profileId: id,
    profileName: id,
    scope: id,
    result: ok
      ? {
          ok: true,
          gross: [{ currency: "usd", amount: 150000 }],
          grossTruncated: false,
          period,
          since,
          available: currencies.map((currency) => ({ currency, amount: 4567820 })),
          updatedAt: 1,
        }
      : { ok: false, errorKind: "auth" },
  });
  const options = { maxItems: 12, notLoaded: 0, withoutKey: 0, now, timeZone: "Europe/Zurich" };

  it("shows each account's balance and gross volume, failures first behind a summary", () => {
    const stats = allAccountsStats([entry("Acme"), entry("Side", false)], "live", options);
    expect(stats.map((s) => [s.id, s.title, s.value])).toEqual([
      ["summary", "Live · 1 Error", "1 of 2"],
      ["Side", "Side", "Error"],
      ["Acme", "Acme", "$45.7K"],
      ["Acme:gross", "Today · Acme", "$1,500.00"],
    ]);
    expect(stats[1].detail).toBe("Key rejected: open Manage Stripe Accounts");
    expect(stats.slice(1).map((s) => s.profileId)).toEqual(["Side", "Acme", "Acme"]);
    expect(stats[2].detail).toBe("Available: $45,678.20");
    expect(stats[3].detail).toBe("Gross today: $1,500.00");
  });

  it("names the environment in the first account's title when there is no summary", () => {
    const stats = allAccountsStats([entry("Acme"), entry("Side")], "live", options);
    expect(stats.map((s) => [s.id, s.title])).toEqual([
      ["Acme", "Live · Acme"],
      ["Acme:gross", "Today · Acme"],
      ["Side", "Side"],
      ["Side:gross", "Today · Side"],
    ]);
  });

  it("names the period before the account", () => {
    const week = Date.UTC(2026, 11, 6, 23) / 1000;
    const month = Date.UTC(2026, 10, 30, 23) / 1000;
    const stats = allAccountsStats(
      [entry("Acme", true, ["usd"], "week", week), entry("Side", true, ["usd"], "month", month)],
      "live",
      options,
    );
    expect(stats.filter((s) => s.id.endsWith(":gross")).map((s) => s.title)).toEqual(["Week · Acme", "Month · Side"]);
    expect(stats[1].detail).toBe("Gross this week: $1,500.00");
    expect(stats.every((s) => !s.stale)).toBe(true);
  });

  it("says when gross volume is from the period before and marks only it stale", () => {
    const lastWeek = Date.UTC(2026, 10, 29, 23) / 1000;
    const [balance, gross] = allAccountsStats([entry("Acme", true, ["usd"], "week", lastWeek)], "live", options);
    expect(gross.title).toBe("Last Week · Acme");
    expect(gross.detail).toContain("This week's numbers haven't loaded yet");
    expect(gross.stale).toBe(true);
    expect(balance.stale).toBeFalsy();
    const older = Date.UTC(2026, 10, 22, 23) / 1000;
    expect(allAccountsStats([entry("Acme", true, ["usd"], "week", older)], "live", options)[1].title).toBe(
      "Earlier · Acme",
    );
  });

  it("puts other currencies in the tooltips, not the titles", () => {
    const stats = allAccountsStats([entry("Acme", true, ["chf", "usd", "eur"])], "live", options);
    expect(stats[0].title).toBe("Live · Acme");
    expect(stats[0].detail).toContain("3 currencies, not converted");
  });

  it("marks capped gross volume with +", () => {
    const capped = entry("Acme");
    if (capped.result.ok) capped.result.grossTruncated = true;
    expect(allAccountsStats([capped], "live", options)[1].value).toBe("$1,500.00+");
  });

  it("gives each account one stat, gross volume in its tooltip, when two each don't fit", () => {
    const entries = Array.from({ length: 11 }, (_, i) => entry(`P${i}`));
    const stats = allAccountsStats(entries, "test", { ...options, notLoaded: 4, withoutKey: 2 });
    expect(stats).toHaveLength(12);
    expect(stats[0]).toMatchObject({ id: "summary", title: "Test · 4 Not Shown · 2 No Key", value: "11 of 17" });
    expect(stats[0].detail).toContain("2 accounts without a Test key");
    expect(stats[0].detail).toContain("Gross volume is in each account's tooltip");
    expect(stats[1]).toMatchObject({ id: "P0", title: "P0" });
    expect(stats[1].detail).toBe("Available: $45,678.20 · Gross today: $1,500.00");
  });

  it("adds a summary when there are more stats than a narrow card shows", () => {
    const stats = allAccountsStats(
      Array.from({ length: 3 }, (_, i) => entry(`P${i}`)),
      "live",
      options,
    );
    expect(stats[0]).toMatchObject({ title: "Live Accounts", value: "3" });
    expect(stats.map((s) => s.title).slice(1, 3)).toEqual(["P0", "Today · P0"]);
    expect(stats).toHaveLength(7);
  });
});

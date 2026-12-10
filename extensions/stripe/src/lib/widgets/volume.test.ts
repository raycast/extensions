import { describe, expect, it } from "vitest";
import { describeEarlierPeriod, isVolumeSummary, loadVolume, summarizeVolume } from "@src/lib/widgets/volume";
import { HOUR, NOW, NOW_S, charge, listEndpoint, refund } from "@src/lib/widgets/fixtures";
import { startOfLocalDay, startOfPeriod } from "@src/lib/widgets/time";

const since = startOfLocalDay(NOW, "Europe/Zurich");

describe("summarizeVolume", () => {
  it("sums succeeded charges per currency and counts successes and failures", () => {
    const summary = summarizeVolume(
      [
        charge({ amount: 4900, currency: "chf" }),
        charge({ amount: 150000, currency: "usd" }),
        charge({ amount: 2500, currency: "usd" }),
        charge({ amount: 19900, currency: "eur", status: "failed" }),
        charge({ amount: 2500, currency: "eur", status: "pending" }),
        charge({ amount: 99999, currency: "usd", created: since - 1 }),
      ],
      [refund({ amount: 4900, currency: "usd" }), refund({ amount: 100, status: "failed" })],
      since,
    );
    // Most payments first (USD: 2, CHF: 1): amounts in different currencies are never compared.
    expect(summary.gross).toEqual([
      { currency: "usd", amount: 152500, count: 2 },
      { currency: "chf", amount: 4900, count: 1 },
    ]);
    expect(summary.succeeded).toBe(3);
    expect(summary.failed).toBe(1);
    expect(summary.refunded).toEqual([{ currency: "usd", amount: 4900, count: 1 }]);
    expect(summary.chargesTruncated).toBe(false);
    expect(summary.refundsTruncated).toBe(false);
  });

  it("does not subtract refunds from gross volume and counts pending refunds", () => {
    const summary = summarizeVolume(
      [charge({ amount: 1000 })],
      [refund({ amount: 1000, status: "pending" }), refund({ amount: 1, status: "canceled" })],
      since,
    );
    expect(summary.gross).toEqual([{ currency: "usd", amount: 1000, count: 1 }]);
    expect(summary.refunded).toEqual([{ currency: "usd", amount: 1000, count: 1 }]);
  });

  it("counts captured amounts only: no uncaptured authorizations, partial captures at what was captured", () => {
    const summary = summarizeVolume(
      [
        charge({ amount: 5000, amount_captured: 0, captured: false }),
        charge({ amount: 10000, amount_captured: 6000, captured: true }),
        charge({ amount: 2000 }),
      ],
      [],
      since,
    );
    expect(summary.gross).toEqual([{ currency: "usd", amount: 8000, count: 2 }]);
    expect(summary.succeeded).toBe(2);
  });

  it("orders currencies by number of payments, not by amount", () => {
    const summary = summarizeVolume(
      [
        charge({ amount: 1_000_000, currency: "jpy" }),
        charge({ amount: 100, currency: "eur" }),
        charge({ amount: 100, currency: "eur" }),
      ],
      [],
      since,
    );
    expect(summary.gross.map((g) => g.currency)).toEqual(["eur", "jpy"]);
  });

  it("leads with the account's default currency", () => {
    const summary = summarizeVolume(
      [charge({ amount: 4900, currency: "chf" }), charge({ amount: 150000, currency: "usd" })],
      [],
      since,
      { defaultCurrency: "chf" },
    );
    expect(summary.gross.map((g) => g.currency)).toEqual(["chf", "usd"]);
    expect(summary.defaultCurrency).toBe("chf");
  });

  it("is empty on a quiet day", () => {
    expect(summarizeVolume([], [], since)).toMatchObject({ gross: [], succeeded: 0, failed: 0, refunded: [] });
  });
});

describe("loadVolume", () => {
  it("asks Stripe only for objects created since local midnight", async () => {
    const charges = listEndpoint([charge({ created: NOW_S - HOUR }), charge({ created: since - 10 })]);
    const refunds = listEndpoint([refund()]);
    const summary = await loadVolume(
      {
        charges,
        refunds,
        accounts: { retrieveCurrent: async () => ({ default_currency: "usd" }) },
      },
      NOW,
      "today",
      "Europe/Zurich",
    );
    expect(charges.calls[0]).toEqual({ limit: 100, created: { gte: since } });
    expect(refunds.calls[0]).toEqual({ limit: 100, created: { gte: since } });
    expect(summary.succeeded).toBe(1);
    expect(summary.since).toBe(since);
    expect(summary.period).toBe("today");
  });

  it("asks for the week from Monday and the month from the 1st, local time", async () => {
    const zone = "Europe/Zurich";
    const monday = startOfPeriod(NOW, "week", zone);
    const first = startOfPeriod(NOW, "month", zone);
    // Thu 10 Dec 2026: the week started Mon 7 Dec 00:00 CET, the month 1 Dec 00:00 CET.
    expect(monday).toBe(Date.UTC(2026, 11, 6, 23) / 1000);
    expect(first).toBe(Date.UTC(2026, 10, 30, 23) / 1000);
    const items = [
      charge({ amount: 100, created: NOW_S - HOUR }),
      charge({ amount: 200, created: monday + 60 }),
      charge({ amount: 400, created: first + 60 }),
      charge({ amount: 800, created: first - 60 }),
    ];
    const client = () => ({
      charges: listEndpoint(items),
      refunds: listEndpoint([]),
      accounts: { retrieveCurrent: async () => ({ default_currency: "usd" }) },
    });
    const week = client();
    const weekSummary = await loadVolume(week, NOW, "week", zone);
    expect(week.charges.calls[0]).toEqual({ limit: 100, created: { gte: monday } });
    expect(weekSummary).toMatchObject({ period: "week", since: monday, succeeded: 2 });
    expect(weekSummary.gross).toEqual([{ currency: "usd", amount: 300, count: 2 }]);
    const month = client();
    const monthSummary = await loadVolume(month, NOW, "month", zone);
    expect(month.charges.calls[0]).toEqual({ limit: 100, created: { gte: first } });
    expect(monthSummary.gross).toEqual([{ currency: "usd", amount: 700, count: 3 }]);
  });

  it("caps the pages it reads and says so", async () => {
    const many = Array.from({ length: 1050 }, () => charge());
    const charges = listEndpoint(many);
    const summary = await loadVolume(
      {
        charges,
        refunds: listEndpoint([]),
        accounts: { retrieveCurrent: async () => Promise.reject(new Error("no permission")) },
      },
      NOW,
      "today",
      "Europe/Zurich",
    );
    expect(charges.calls).toHaveLength(10);
    expect(summary.succeeded).toBe(1000);
    expect(summary.chargesTruncated).toBe(true);
    expect(summary.refundsTruncated).toBe(false);
    expect(summary.defaultCurrency).toBeUndefined();
  });

  it("reads more pages for longer periods", async () => {
    const many = () => listEndpoint(Array.from({ length: 3050 }, () => charge()));
    const load = async (period: "week" | "month") => {
      const charges = many();
      const summary = await loadVolume(
        { charges, refunds: listEndpoint([]), accounts: { retrieveCurrent: async () => ({}) } },
        NOW,
        period,
        "Europe/Zurich",
      );
      return { calls: charges.calls.length, summary };
    };
    const week = await load("week");
    expect(week.calls).toBe(20);
    expect(week.summary).toMatchObject({ succeeded: 2000, chargesTruncated: true });
    const month = await load("month");
    expect(month.calls).toBe(30);
    expect(month.summary).toMatchObject({ succeeded: 3000, chargesTruncated: true });
  });
});

describe("describeEarlierPeriod", () => {
  it("is undefined for today's numbers and names an earlier day", () => {
    expect(describeEarlierPeriod({ since, period: "today" }, NOW, { timeZone: "Europe/Zurich" })).toBeUndefined();
    const yesterday = startOfLocalDay((since - 1) * 1000, "Europe/Zurich");
    expect(describeEarlierPeriod({ since: yesterday, period: "today" }, NOW, { timeZone: "Europe/Zurich" })).toBe(
      "Yesterday",
    );
    const earlier = startOfLocalDay((yesterday - 1) * 1000, "Europe/Zurich");
    expect(
      describeEarlierPeriod({ since: earlier, period: "today" }, NOW, { timeZone: "Europe/Zurich", locale: "en-GB" }),
    ).toBe("Tue 8 Dec");
  });

  it("turns a summary from before midnight into yesterday's once the day changes", () => {
    const justAfterMidnight = (since + 60) * 1000;
    const loadedBefore = startOfLocalDay((since - 60) * 1000, "Europe/Zurich");
    expect(
      describeEarlierPeriod({ since: loadedBefore, period: "today" }, justAfterMidnight, { timeZone: "Europe/Zurich" }),
    ).toBe("Yesterday");
  });
});

describe("describeEarlierPeriod for weeks and months", () => {
  const zone = { timeZone: "Europe/Zurich", locale: "en-GB" };
  const week = startOfPeriod(NOW, "week", "Europe/Zurich");
  const month = startOfPeriod(NOW, "month", "Europe/Zurich");

  it("is undefined for the current week and month", () => {
    expect(describeEarlierPeriod({ since: week, period: "week" }, NOW, zone)).toBeUndefined();
    expect(describeEarlierPeriod({ since: month, period: "month" }, NOW, zone)).toBeUndefined();
  });

  it("names the period before as Last Week / Last Month, and older ones by their start", () => {
    const lastWeek = startOfPeriod((week - 1) * 1000, "week", "Europe/Zurich");
    expect(describeEarlierPeriod({ since: lastWeek, period: "week" }, NOW, zone)).toBe("Last Week");
    const twoWeeksAgo = startOfPeriod((lastWeek - 1) * 1000, "week", "Europe/Zurich");
    expect(describeEarlierPeriod({ since: twoWeeksAgo, period: "week" }, NOW, zone)).toBe("Week of Mon 23 Nov");
    const lastMonth = startOfPeriod((month - 1) * 1000, "month", "Europe/Zurich");
    expect(describeEarlierPeriod({ since: lastMonth, period: "month" }, NOW, zone)).toBe("Last Month");
    const october = startOfPeriod((lastMonth - 1) * 1000, "month", "Europe/Zurich");
    expect(describeEarlierPeriod({ since: october, period: "month" }, NOW, zone)).toBe("Oct 2026");
  });

  it("turns this week's numbers into last week's on Monday at midnight", () => {
    const nextMonday = Date.UTC(2026, 11, 13, 23, 1);
    expect(describeEarlierPeriod({ since: week, period: "week" }, nextMonday, zone)).toBe("Last Week");
    // Sunday 23:59 is still the same week.
    expect(
      describeEarlierPeriod({ since: week, period: "week" }, Date.UTC(2026, 11, 13, 22, 59), zone),
    ).toBeUndefined();
  });
});

describe("isVolumeSummary", () => {
  it("accepts a summary and rejects other widgets' data", () => {
    expect(isVolumeSummary(summarizeVolume([charge()], [], since))).toBe(true);
    expect(isVolumeSummary([{ id: "dp_1", kind: "dispute" }])).toBe(false);
    expect(isVolumeSummary({ currencies: [], currencyCount: 0 })).toBe(false);
    expect(isVolumeSummary({ gross: [], succeeded: 1, failed: 0, refunded: [], truncated: false, since: 1 })).toBe(
      false,
    );
    expect(isVolumeSummary(null)).toBe(false);
    const withoutPeriod: Record<string, unknown> = { ...summarizeVolume([], [], since) };
    delete withoutPeriod.period;
    expect(isVolumeSummary(withoutPeriod)).toBe(false);
    expect(isVolumeSummary({ ...withoutPeriod, period: "year" })).toBe(false);
  });
});

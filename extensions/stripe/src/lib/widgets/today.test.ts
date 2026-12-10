import { describe, expect, it } from "vitest";
import { describeEarlierDay, isTodaySummary, loadToday, summarizeToday } from "@src/lib/widgets/today";
import { HOUR, NOW, NOW_S, charge, listEndpoint, refund } from "@src/lib/widgets/fixtures";
import { startOfLocalDay } from "@src/lib/widgets/time";

const since = startOfLocalDay(NOW, "Europe/Zurich");

describe("summarizeToday", () => {
  it("sums succeeded charges per currency and counts successes and failures", () => {
    const summary = summarizeToday(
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
    const summary = summarizeToday(
      [charge({ amount: 1000 })],
      [refund({ amount: 1000, status: "pending" }), refund({ amount: 1, status: "canceled" })],
      since,
    );
    expect(summary.gross).toEqual([{ currency: "usd", amount: 1000, count: 1 }]);
    expect(summary.refunded).toEqual([{ currency: "usd", amount: 1000, count: 1 }]);
  });

  it("counts captured amounts only: no uncaptured authorizations, partial captures at what was captured", () => {
    const summary = summarizeToday(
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
    const summary = summarizeToday(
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
    const summary = summarizeToday(
      [charge({ amount: 4900, currency: "chf" }), charge({ amount: 150000, currency: "usd" })],
      [],
      since,
      { defaultCurrency: "chf" },
    );
    expect(summary.gross.map((g) => g.currency)).toEqual(["chf", "usd"]);
    expect(summary.defaultCurrency).toBe("chf");
  });

  it("is empty on a quiet day", () => {
    expect(summarizeToday([], [], since)).toMatchObject({ gross: [], succeeded: 0, failed: 0, refunded: [] });
  });
});

describe("loadToday", () => {
  it("asks Stripe only for objects created since local midnight", async () => {
    const charges = listEndpoint([charge({ created: NOW_S - HOUR }), charge({ created: since - 10 })]);
    const refunds = listEndpoint([refund()]);
    const summary = await loadToday(
      {
        charges,
        refunds,
        accounts: { retrieveCurrent: async () => ({ default_currency: "usd" }) },
      },
      NOW,
      "Europe/Zurich",
    );
    expect(charges.calls[0]).toEqual({ limit: 100, created: { gte: since } });
    expect(refunds.calls[0]).toEqual({ limit: 100, created: { gte: since } });
    expect(summary.succeeded).toBe(1);
    expect(summary.since).toBe(since);
  });

  it("caps the pages it reads and says so", async () => {
    const many = Array.from({ length: 1050 }, () => charge());
    const charges = listEndpoint(many);
    const summary = await loadToday(
      {
        charges,
        refunds: listEndpoint([]),
        accounts: { retrieveCurrent: async () => Promise.reject(new Error("no permission")) },
      },
      NOW,
      "Europe/Zurich",
    );
    expect(charges.calls).toHaveLength(10);
    expect(summary.succeeded).toBe(1000);
    expect(summary.chargesTruncated).toBe(true);
    expect(summary.refundsTruncated).toBe(false);
    expect(summary.defaultCurrency).toBeUndefined();
  });
});

describe("describeEarlierDay", () => {
  it("is undefined for today's numbers and names an earlier day", () => {
    expect(describeEarlierDay({ since }, NOW, { timeZone: "Europe/Zurich" })).toBeUndefined();
    const yesterday = startOfLocalDay((since - 1) * 1000, "Europe/Zurich");
    expect(describeEarlierDay({ since: yesterday }, NOW, { timeZone: "Europe/Zurich" })).toBe("Yesterday");
    const earlier = startOfLocalDay((yesterday - 1) * 1000, "Europe/Zurich");
    expect(describeEarlierDay({ since: earlier }, NOW, { timeZone: "Europe/Zurich", locale: "en-GB" })).toBe(
      "Tue 8 Dec",
    );
  });

  it("turns a summary from before midnight into yesterday's once the day changes", () => {
    const justAfterMidnight = (since + 60) * 1000;
    const loadedBefore = startOfLocalDay((since - 60) * 1000, "Europe/Zurich");
    expect(describeEarlierDay({ since: loadedBefore }, justAfterMidnight, { timeZone: "Europe/Zurich" })).toBe(
      "Yesterday",
    );
  });
});

describe("isTodaySummary", () => {
  it("accepts a summary and rejects other widgets' data", () => {
    expect(isTodaySummary(summarizeToday([charge()], [], since))).toBe(true);
    expect(isTodaySummary([{ id: "dp_1", kind: "dispute" }])).toBe(false);
    expect(isTodaySummary({ currencies: [], currencyCount: 0 })).toBe(false);
    expect(isTodaySummary({ gross: [], succeeded: 1, failed: 0, refunded: [], truncated: false, since: 1 })).toBe(
      false,
    );
    expect(isTodaySummary(null)).toBe(false);
  });
});

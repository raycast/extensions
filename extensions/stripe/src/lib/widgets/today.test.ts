import { describe, expect, it } from "vitest";
import { loadToday, summarizeToday } from "@src/lib/widgets/today";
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
    expect(summary.gross).toEqual([
      { currency: "usd", amount: 152500 },
      { currency: "chf", amount: 4900 },
    ]);
    expect(summary.succeeded).toBe(3);
    expect(summary.failed).toBe(1);
    expect(summary.refunded).toEqual([{ currency: "usd", amount: 4900 }]);
    expect(summary.truncated).toBe(false);
  });

  it("does not subtract refunds from gross volume and counts pending refunds", () => {
    const summary = summarizeToday(
      [charge({ amount: 1000 })],
      [refund({ amount: 1000, status: "pending" }), refund({ amount: 1, status: "canceled" })],
      since,
    );
    expect(summary.gross).toEqual([{ currency: "usd", amount: 1000 }]);
    expect(summary.refunded).toEqual([{ currency: "usd", amount: 1000 }]);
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
    const many = Array.from({ length: 450 }, () => charge());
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
    expect(charges.calls).toHaveLength(3);
    expect(summary.succeeded).toBe(300);
    expect(summary.truncated).toBe(true);
    expect(summary.defaultCurrency).toBeUndefined();
  });
});

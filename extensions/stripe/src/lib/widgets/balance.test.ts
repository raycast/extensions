import { describe, expect, it } from "vitest";
import { findNextPayout, isBalanceSummary, loadBalance, summarizeBalance } from "@src/lib/widgets/balance";
import { HOUR, NOW_S, listEndpoint, payout } from "@src/lib/widgets/fixtures";

const balance = {
  available: [
    { amount: 1284550, currency: "chf", source_types: { card: 1284550 } },
    { amount: 4567820, currency: "usd", source_types: { card: 4567820 } },
    { amount: 1250000, currency: "jpy", source_types: { card: 1250000 } },
  ],
  pending: [
    { amount: 129900, currency: "chf", source_types: { card: 129900 } },
    { amount: -12000, currency: "eur", source_types: { card: -12000 } },
  ],
};

describe("summarizeBalance", () => {
  it("joins available and pending per currency, by currency code (amounts can't be ranked across currencies)", () => {
    expect(summarizeBalance(balance)).toEqual([
      { currency: "chf", available: 1284550, pending: 129900 },
      { currency: "eur", available: 0, pending: -12000 },
      { currency: "jpy", available: 1250000, pending: 0 },
      { currency: "usd", available: 4567820, pending: 0 },
    ]);
  });

  it("puts the default currency first", () => {
    expect(summarizeBalance(balance, "usd").map((b) => b.currency)).toEqual(["usd", "chf", "eur", "jpy"]);
  });
});

describe("findNextPayout", () => {
  it("picks the pending or in-transit payout that arrives first", () => {
    const soon = payout({ id: "po_soon", status: "in_transit", arrival_date: NOW_S + 24 * HOUR });
    const next = findNextPayout([
      payout({ status: "paid", arrival_date: NOW_S - HOUR }),
      payout({ status: "failed", arrival_date: NOW_S }),
      payout({ status: "pending", arrival_date: NOW_S + 48 * HOUR }),
      soon,
    ]);
    expect(next).toEqual({
      id: "po_soon",
      amount: soon.amount,
      currency: soon.currency,
      arrivalDate: soon.arrival_date,
      status: "in_transit",
    });
  });

  it("is undefined without upcoming payouts", () => {
    expect(findNextPayout([payout({ status: "paid" })])).toBeUndefined();
  });
});

describe("loadBalance", () => {
  it("reads the balance, upcoming payouts by status and the default currency", async () => {
    const payouts = listEndpoint([
      payout({ id: "po_a", status: "pending", arrival_date: NOW_S + 48 * HOUR }),
      payout({ id: "po_b", status: "in_transit", arrival_date: NOW_S + 24 * HOUR }),
      payout({ id: "po_c", status: "paid" }),
    ]);
    const summary = await loadBalance({
      balance: { retrieve: async () => balance },
      payouts,
      accounts: {
        retrieveCurrent: async () => ({
          default_currency: "CHF",
          settings: { payouts: { schedule: { interval: "monthly" as const, monthly_anchor: 1 } } },
        }),
      },
    });
    expect(summary.payoutSchedule).toBeUndefined();
    expect(payouts.calls.map((c) => c.status).sort()).toEqual(["in_transit", "pending"]);
    expect(summary.nextPayout?.id).toBe("po_b");
    expect(summary.currencies[0].currency).toBe("chf");
    expect(summary.currencyCount).toBe(4);
  });

  it("keeps at most 12 currencies but counts all", async () => {
    const codes = ["usd", "eur", "chf", "gbp", "jpy", "sek", "nok", "dkk", "pln", "czk", "huf", "aud", "cad", "nzd"];
    const summary = await loadBalance({
      balance: {
        retrieve: async () => ({
          available: codes.map((currency, i) => ({ amount: 1000 + i, currency, source_types: {} })),
          pending: [],
        }),
      },
      payouts: listEndpoint([]),
      accounts: { retrieveCurrent: async () => ({ default_currency: undefined }) },
    });
    expect(summary.currencies).toHaveLength(12);
    expect(summary.currencyCount).toBe(14);
  });
});

describe("loadBalance without a created payout", () => {
  const monthly = {
    default_currency: "chf",
    settings: {
      payouts: {
        schedule: { interval: "monthly" as const, monthly_anchor: 1, delay_days: 7, extra: "dropped" },
      },
    },
  };
  const client = (account: unknown) => ({
    balance: { retrieve: async () => balance },
    payouts: listEndpoint([payout({ status: "paid" })]),
    accounts: {
      retrieveCurrent: async () => {
        if (account instanceof Error) throw account;
        return account as typeof monthly;
      },
    },
  });

  it("returns Stripe's payout schedule as given, without estimating a date or amount", async () => {
    const summary = await loadBalance(client(monthly));
    expect(summary.nextPayout).toBeUndefined();
    expect(summary.payoutSchedule).toEqual({ interval: "monthly", monthly_anchor: 1, delay_days: 7 });
    expect(isBalanceSummary(summary)).toBe(true);
  });

  it("keeps the balance when the account can't be read (restricted key), without a schedule", async () => {
    const summary = await loadBalance(client(new Error("permission")));
    expect(summary.currencies.map((c) => c.currency)).toEqual(["chf", "eur", "jpy", "usd"]);
    expect(summary.defaultCurrency).toBeUndefined();
    expect(summary.payoutSchedule).toBeUndefined();
  });
});

describe("isBalanceSummary", () => {
  it("accepts a balance summary and rejects other widgets' data", () => {
    expect(isBalanceSummary({ currencies: [{ currency: "chf", available: 1, pending: 0 }], currencyCount: 1 })).toBe(
      true,
    );
    expect(isBalanceSummary({ gross: [], succeeded: 0, failed: 0, refunded: [], since: 0 })).toBe(false);
    expect(isBalanceSummary([])).toBe(false);
    const base = { currencies: [], currencyCount: 0 };
    expect(isBalanceSummary({ ...base, payoutSchedule: { interval: "manual" } })).toBe(true);
    expect(isBalanceSummary({ ...base, payoutSchedule: null })).toBe(false);
    expect(isBalanceSummary({ ...base, payoutSchedule: "monthly" })).toBe(false);
  });
});

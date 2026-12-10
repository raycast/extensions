import { describe, expect, it } from "vitest";
import { findNextPayout, isBalanceSummary, loadBalance, summarizeBalance } from "@src/lib/widgets/balance";
import { HOUR, NOW, NOW_S, balanceTransaction, listEndpoint, payout } from "@src/lib/widgets/fixtures";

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
    const balanceTransactions = listEndpoint([balanceTransaction()]);
    const payouts = listEndpoint([
      payout({ id: "po_a", status: "pending", arrival_date: NOW_S + 48 * HOUR }),
      payout({ id: "po_b", status: "in_transit", arrival_date: NOW_S + 24 * HOUR }),
      payout({ id: "po_c", status: "paid" }),
    ]);
    const summary = await loadBalance({
      balance: { retrieve: async () => balance },
      payouts,
      accounts: { retrieveCurrent: async () => ({ default_currency: "CHF" }) },
      balanceTransactions,
    });
    expect(balanceTransactions.calls).toHaveLength(0);
    expect(summary.payoutEstimate).toBeUndefined();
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
      balanceTransactions: listEndpoint([]),
    });
    expect(summary.currencies).toHaveLength(12);
    expect(summary.currencyCount).toBe(14);
  });
});

describe("loadBalance without a created payout", () => {
  const DAY = 24 * HOUR;
  /** 4 Jan 2027 00:00 UTC: the cut-off for funds in the payout of 4 Jan. */
  const JAN_4 = Date.UTC(2027, 0, 4) / 1000;
  const monthly = {
    default_currency: "chf",
    settings: {
      payouts: { schedule: { interval: "monthly", monthly_anchor: 4, delay_days: 7 } },
      dashboard: { timezone: "Europe/Zurich" },
    },
  };
  const client = (account: unknown, transactions = listEndpoint<ReturnType<typeof balanceTransaction>>([])) => ({
    balance: { retrieve: async () => balance },
    payouts: listEndpoint([payout({ status: "paid" })]),
    accounts: {
      retrieveCurrent: async () => {
        if (account instanceof Error) throw account;
        return account as typeof monthly;
      },
    },
    balanceTransactions: transactions,
  });

  it("estimates the next scheduled payout from available balance and incoming transactions", async () => {
    const transactions = listEndpoint([
      balanceTransaction({ currency: "chf", net: 50000, available_on: NOW_S + 3 * DAY }),
      balanceTransaction({ currency: "chf", net: -2000, available_on: JAN_4 }),
      balanceTransaction({ currency: "chf", net: 99999, available_on: JAN_4 + DAY }),
      balanceTransaction({ currency: "usd", net: 700, status: "available", available_on: NOW_S - DAY }),
    ]);
    const summary = await loadBalance(client(monthly, transactions), NOW, "UTC");
    expect(transactions.calls[0]).toMatchObject({ limit: 100, created: { gte: NOW_S - 60 * DAY } });
    expect(summary.payoutEstimate).toEqual({
      kind: "scheduled",
      date: "2027-01-04",
      amounts: [
        { currency: "chf", amount: 1284550 + 50000 - 2000 },
        { currency: "jpy", amount: 1250000 },
        { currency: "usd", amount: 4567820 },
      ],
      truncated: false,
    });
    expect(isBalanceSummary(summary)).toBe(true);
  });

  it("marks the estimate when more transactions exist than the page cap reads", async () => {
    const many = Array.from({ length: 1001 }, () => balanceTransaction({ currency: "chf", net: 1 }));
    const transactions = listEndpoint(many);
    const summary = await loadBalance(client(monthly, transactions), NOW, "UTC");
    expect(transactions.calls).toHaveLength(10);
    expect(summary.payoutEstimate).toMatchObject({ kind: "scheduled", truncated: true });
  });

  it("says manual payouts without reading transactions", async () => {
    const transactions = listEndpoint([balanceTransaction()]);
    const manual = { ...monthly, settings: { payouts: { schedule: { interval: "manual", delay_days: 7 } } } };
    const summary = await loadBalance(client(manual, transactions), NOW, "UTC");
    expect(summary.payoutEstimate).toEqual({ kind: "manual" });
    expect(transactions.calls).toHaveLength(0);
  });

  it("keeps the balance when the account can't be read (restricted key), with the schedule unavailable", async () => {
    const summary = await loadBalance(client(new Error("permission")), NOW, "UTC");
    expect(summary.currencies.map((c) => c.currency)).toEqual(["chf", "eur", "jpy", "usd"]);
    expect(summary.defaultCurrency).toBeUndefined();
    expect(summary.payoutEstimate).toEqual({ kind: "unavailable" });
  });

  it("is unavailable when transactions can't be read or the account has no schedule", async () => {
    const failing = {
      list: async () => {
        throw new Error("permission");
      },
      calls: [],
    };
    expect((await loadBalance(client(monthly, failing), NOW, "UTC")).payoutEstimate).toEqual({ kind: "unavailable" });
    expect((await loadBalance(client({ default_currency: "chf" }), NOW, "UTC")).payoutEstimate).toEqual({
      kind: "unavailable",
    });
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
    expect(isBalanceSummary({ ...base, payoutEstimate: { kind: "manual" } })).toBe(true);
    expect(isBalanceSummary({ ...base, payoutEstimate: { kind: "scheduled", date: "2027-01-04" } })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import {
  formatRecurringTotal,
  getCurrentPeriodEnd,
  getInvoiceRefundTarget,
  getRecurringTotal,
} from "@src/lib/subscriptions";

const sub = (ends: number[]) =>
  ({ items: { data: ends.map((e) => ({ current_period_end: e })) } }) as unknown as Stripe.Subscription;

type PaymentInput = Partial<Omit<Stripe.InvoicePayment, "payment">> & {
  payment: Partial<Stripe.InvoicePayment.Payment>;
};

const payment = ({ payment, ...rest }: PaymentInput) =>
  ({
    status: "paid",
    amount_paid: 1000,
    currency: "usd",
    is_default: false,
    ...rest,
    payment: { type: "payment_intent", ...payment },
  }) as Stripe.InvoicePayment;

const invoice = (payments: Stripe.InvoicePayment[]) => ({ payments: { data: payments } }) as unknown as Stripe.Invoice;

describe("getCurrentPeriodEnd", () => {
  it("returns the earliest item period end", () => expect(getCurrentPeriodEnd(sub([300, 100, 200]))).toBe(100));
  it("returns null without items", () => expect(getCurrentPeriodEnd(sub([]))).toBeNull());
});

describe("getInvoiceRefundTarget", () => {
  it("returns null when nothing was paid", () => {
    expect(getInvoiceRefundTarget(invoice([]))).toBeNull();
    expect(
      getInvoiceRefundTarget(invoice([payment({ status: "open", payment: { payment_intent: "pi_1" } })])),
    ).toBeNull();
  });
  it("prefers the default payment", () => {
    const t = getInvoiceRefundTarget(
      invoice([
        payment({ amount_paid: 5000, payment: { payment_intent: "pi_big" } }),
        payment({ is_default: true, amount_paid: 1200, payment: { payment_intent: "pi_default" } }),
      ]),
    );
    expect(t).toEqual({ paymentIntentId: "pi_default", chargeId: undefined, amountPaid: 1200, currency: "usd" });
  });
  it("falls back to the most recently paid payment and accepts expanded objects", () => {
    const t = getInvoiceRefundTarget(
      invoice([
        payment({
          amount_paid: 4000,
          created: 100,
          status_transitions: { paid_at: 110, canceled_at: null },
          payment: { charge: "ch_old_big" },
        }),
        payment({
          amount_paid: 900,
          created: 200,
          status_transitions: { paid_at: 210, canceled_at: null },
          payment: { charge: { id: "ch_latest" } as Stripe.Charge },
        }),
      ]),
    );
    expect(t?.chargeId).toBe("ch_latest");
    expect(t?.amountPaid).toBe(900);
  });
  it("uses created when paid_at is missing or tied", () => {
    const t = getInvoiceRefundTarget(
      invoice([
        payment({ created: 300, payment: { charge: "ch_newer" } }),
        payment({ created: 100, payment: { charge: "ch_older" } }),
      ]),
    );
    expect(t?.chargeId).toBe("ch_newer");
  });
});

type ItemInput = {
  unit_amount: number | null;
  quantity?: number;
  currency?: string;
  interval?: Stripe.Price.Recurring.Interval;
  interval_count?: number;
  usage_type?: Stripe.Price.Recurring.UsageType;
};

const subWithItems = (items: ItemInput[]) =>
  ({
    items: {
      data: items.map(
        ({
          unit_amount,
          quantity,
          currency = "usd",
          interval = "month",
          interval_count = 1,
          usage_type = "licensed",
        }) => ({
          quantity,
          price: { unit_amount, currency, recurring: { interval, interval_count, usage_type } },
        }),
      ),
    },
  }) as unknown as Stripe.Subscription;

describe("getRecurringTotal", () => {
  it("multiplies by quantity", () => {
    expect(getRecurringTotal(subWithItems([{ unit_amount: 1000, quantity: 3 }]))).toEqual({
      amount: 3000,
      currency: "usd",
      interval: "month",
      intervalCount: 1,
    });
  });
  it("sums all items with the same interval and currency", () => {
    expect(
      getRecurringTotal(
        subWithItems([
          { unit_amount: 1000, quantity: 2 },
          { unit_amount: 500, quantity: 1 },
        ]),
      )?.amount,
    ).toBe(2500);
  });
  it("is null when an item has no unit amount or is metered", () => {
    expect(getRecurringTotal(subWithItems([{ unit_amount: 1000 }, { unit_amount: null }]))).toBeNull();
    expect(getRecurringTotal(subWithItems([{ unit_amount: 10, usage_type: "metered" }]))).toBeNull();
  });
  it("is null for mixed intervals or currencies, and without items", () => {
    expect(
      getRecurringTotal(subWithItems([{ unit_amount: 1000 }, { unit_amount: 1000, interval: "year" }])),
    ).toBeNull();
    expect(
      getRecurringTotal(subWithItems([{ unit_amount: 1000 }, { unit_amount: 1000, interval_count: 3 }])),
    ).toBeNull();
    expect(getRecurringTotal(subWithItems([{ unit_amount: 1000 }, { unit_amount: 1000, currency: "eur" }]))).toBeNull();
    expect(getRecurringTotal(subWithItems([]))).toBeNull();
  });
});

describe("formatRecurringTotal", () => {
  it("formats single and multi-interval totals", () => {
    expect(formatRecurringTotal({ amount: 2500, currency: "usd", interval: "month", intervalCount: 1 })).toBe(
      "$25.00 / month",
    );
    expect(formatRecurringTotal({ amount: 1000, currency: "jpy", interval: "month", intervalCount: 3 })).toBe(
      "¥1,000 every 3 months",
    );
  });
});

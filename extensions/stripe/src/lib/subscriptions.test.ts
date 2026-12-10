import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { getCurrentPeriodEnd, getInvoiceRefundTarget } from "@src/lib/subscriptions";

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
  it("falls back to the largest paid amount and accepts expanded objects", () => {
    const t = getInvoiceRefundTarget(
      invoice([
        payment({ amount_paid: 900, payment: { charge: "ch_small" } }),
        payment({ amount_paid: 4000, payment: { charge: { id: "ch_big" } as Stripe.Charge } }),
      ]),
    );
    expect(t?.chargeId).toBe("ch_big");
    expect(t?.amountPaid).toBe(4000);
  });
});

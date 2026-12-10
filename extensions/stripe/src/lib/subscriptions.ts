import type Stripe from "stripe";

/**
 * Subscription and invoice helpers for API version 2026-11-18 and later, where `Invoice.charge` is gone
 * (payments live in `Invoice.payments`) and billing periods live on subscription items.
 * No Raycast imports: unit tested in subscriptions.test.ts.
 */

/** End of the current billing period: the earliest `current_period_end` across items, or null. */
export const getCurrentPeriodEnd = (subscription: Stripe.Subscription): number | null => {
  const ends = subscription.items.data.map((item) => item.current_period_end).filter((v) => typeof v === "number");
  return ends.length ? Math.min(...ends) : null;
};

export type InvoiceRefundTarget = {
  /** Pass to `refunds.create` as `payment_intent` when set, otherwise `charge`. */
  paymentIntentId?: string;
  chargeId?: string;
  /** Amount the invoice payment collected, in minor units. The refundable remainder may be lower. */
  amountPaid: number;
  currency: string;
};

const idOf = (value: string | { id: string } | undefined): string | undefined =>
  typeof value === "string" ? value : value?.id;

/**
 * Picks the paid payment of an invoice to refund. Needs the invoice retrieved with `expand: ["payments"]`.
 * Prefers the default payment, then the largest paid amount. Returns null when nothing was paid.
 */
export const getInvoiceRefundTarget = (invoice: Stripe.Invoice): InvoiceRefundTarget | null => {
  const paid = (invoice.payments?.data ?? []).filter((p) => p.status === "paid" && (p.amount_paid ?? 0) > 0);
  if (!paid.length) return null;
  const chosen =
    paid.find((p) => p.is_default) ?? [...paid].sort((a, b) => (b.amount_paid ?? 0) - (a.amount_paid ?? 0))[0];
  const paymentIntentId = idOf(chosen.payment.payment_intent);
  const chargeId = idOf(chosen.payment.charge);
  if (!paymentIntentId && !chargeId) return null;
  return { paymentIntentId, chargeId, amountPaid: chosen.amount_paid ?? 0, currency: chosen.currency };
};

import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { getStripeId } from "@src/lib/mappers/shared";

/**
 * Subscription and invoice helpers for API version 2026-11-18 and later, where `Invoice.charge` is gone
 * (payments live in `Invoice.payments`) and billing periods live on subscription items.
 * No Raycast imports.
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

const paidAt = (payment: Stripe.InvoicePayment): number => payment.status_transitions?.paid_at ?? 0;

/**
 * Picks the paid payment of an invoice to refund. Needs the invoice retrieved with `expand: ["payments"]`.
 * Prefers the default payment, then the most recently paid one (`status_transitions.paid_at`, then `created`).
 * Returns null when nothing was paid.
 */
export const getInvoiceRefundTarget = (invoice: Stripe.Invoice): InvoiceRefundTarget | null => {
  const paid = (invoice.payments?.data ?? []).filter((p) => p.status === "paid" && (p.amount_paid ?? 0) > 0);
  if (!paid.length) return null;
  const chosen =
    paid.find((p) => p.is_default) ??
    [...paid].sort((a, b) => paidAt(b) - paidAt(a) || (b.created ?? 0) - (a.created ?? 0))[0];
  const paymentIntentId = getStripeId(chosen.payment.payment_intent) || undefined;
  const chargeId = getStripeId(chosen.payment.charge) || undefined;
  if (!paymentIntentId && !chargeId) return null;
  return { paymentIntentId, chargeId, amountPaid: chosen.amount_paid ?? 0, currency: chosen.currency };
};

export type RecurringTotal = {
  /** Sum of `unit_amount × quantity` over all items, in minor units, before discounts and tax. */
  amount: number;
  currency: string;
  interval: Stripe.Price.Recurring.Interval;
  intervalCount: number;
};

/**
 * List-price total a subscription bills per interval: the sum of `unit_amount × quantity` over all items.
 * Returns null when it cannot be stated as one number: no items, an item without a unit amount (tiered or
 * custom prices), a metered item, or items with different currencies or billing intervals.
 */
export const getRecurringTotal = (subscription: Stripe.Subscription): RecurringTotal | null => {
  const items = subscription.items?.data ?? [];
  if (!items.length) return null;
  let total: RecurringTotal | null = null;
  for (const item of items) {
    const price = item.price;
    const recurring = price?.recurring;
    if (price?.unit_amount == null || !recurring || recurring.usage_type === "metered") return null;
    const intervalCount = recurring.interval_count ?? 1;
    const line = price.unit_amount * (item.quantity ?? 1);
    if (!total) {
      total = { amount: line, currency: price.currency, interval: recurring.interval, intervalCount };
      continue;
    }
    if (
      total.currency !== price.currency ||
      total.interval !== recurring.interval ||
      total.intervalCount !== intervalCount
    ) {
      return null;
    }
    total.amount += line;
  }
  return total;
};

/** "/ month" or "every 3 months". */
export const formatBillingInterval = (interval: Stripe.Price.Recurring.Interval, intervalCount = 1): string =>
  intervalCount > 1 ? `every ${intervalCount} ${interval}s` : `/ ${interval}`;

/** "$25.00 / month" or "$75.00 every 3 months". */
export const formatRecurringTotal = (total: RecurringTotal): string =>
  `${formatAmount(total.amount, total.currency)} ${formatBillingInterval(total.interval, total.intervalCount)}`;

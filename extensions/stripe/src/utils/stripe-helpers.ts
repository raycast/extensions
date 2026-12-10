import type Stripe from "stripe";
import { formatAmount as formatMoney } from "@src/lib/money";
import { formatAddress, getStripeId as getId } from "@src/lib/mappers/shared";
import {
  getPaymentIntentStatusLabel,
  paymentIntentRequiresAction as requiresAction,
} from "@src/lib/mappers/payment-intents";

/**
 * Stripe display helpers kept for existing callers. The logic lives in `src/lib` (money, mappers), which is
 * unit tested; new code should import from there directly.
 */

/** Formats a Stripe minor-unit amount, e.g. `formatAmount(1050, "usd")` -> "$10.50", 1000 JPY -> "¥1,000". */
export const formatAmount = (amount: number, currency: string): string => formatMoney(amount, currency);

/** Formats an amount with an explicit sign, e.g. "+$10.50" or "-$3.00" (balance transactions). */
export const formatAmountWithSign = (amount: number, currency: string): string =>
  formatMoney(amount, currency, { signDisplay: true });

/** Formats a Stripe address into a single line. */
export const formatBillingAddress = (address?: Stripe.Address | null): string => formatAddress(address);

/** Id of an expandable field (string id or expanded object); empty string when absent. */
export const getStripeId = <T extends { id: string }>(field: string | T | null | undefined): string => getId(field);

/** Customer id of a charge or payment intent. */
export const getCustomerId = (customer: string | Stripe.Customer | Stripe.DeletedCustomer | null | undefined): string =>
  getId(customer);

/** Payment intent id of a charge. */
export const getPaymentIntentId = (paymentIntent: string | Stripe.PaymentIntent | null | undefined): string =>
  getId(paymentIntent);

/** Source id of a balance transaction. */
export const getSourceId = (source: string | { id: string } | null | undefined): string => getId(source);

/** Whether a charge still has an amount that can be refunded. */
export const isRefundable = (charge: Stripe.Charge): boolean =>
  charge.status === "succeeded" && !charge.refunded && charge.amount > charge.amount_refunded;

/** Human-readable payment intent status, e.g. "requires_capture" -> "Ready to Capture". */
export const getPaymentIntentStatusDescription = (status: Stripe.PaymentIntent.Status): string =>
  getPaymentIntentStatusLabel(status);

/** Whether a payment intent needs action before it can complete. */
export const paymentIntentRequiresAction = (status: Stripe.PaymentIntent.Status): boolean => requiresAction(status);

import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { getStripeId, humanize } from "@src/lib/mappers/shared";
import { STRIPE_DATE_TIME_ZONE } from "@src/lib/widgets/time";
import { DATE_LOCALE } from "@src/constants/formatting";

/** The fields of a `Stripe.BalanceTransaction` the view reads. Any `Stripe.BalanceTransaction` satisfies it. */
export type BalanceTransactionSource = Pick<
  Stripe.BalanceTransaction,
  | "id"
  | "amount"
  | "fee"
  | "net"
  | "currency"
  | "type"
  | "status"
  | "description"
  | "created"
  | "available_on"
  | "source"
>;

export type BalanceTransactionViewModel = {
  id: string;
  /** Signed amount, so rows next to the detail panel lead with it; the type for zero-amount transactions. */
  title: string;
  /** Description, else the type. Omitted when the title already says it. */
  subtitle?: string;
  type: string;
  typeLabel: string;
  statusLabel: string;
  description?: string;
  /** Signed gross amount, e.g. "+$10.00" or "-$5.00". */
  amount: string;
  /** Stripe's fee as a deduction, e.g. "-$0.59" ("$0.00" when there is none). */
  fee: string;
  /** Signed net amount (amount minus fee). */
  net: string;
  created: number;
  availableOn: number;
  /** `available_on` as a date ("11/12/2026"). Stripe sends it as 00:00 UTC, so it is formatted in UTC. */
  availableOnLabel: string;
  sourceId?: string;
};

const signed = (amount: number, currency: string) => formatAmount(amount, currency, { signDisplay: true });

/** Stripe's generated descriptions shout ("REFUND FOR CHARGE (…)", "STRIPE PAYOUT"): the type label says it better. */
const isShouting = (text: string): boolean => /^[A-Z][A-Z\s]{5,}\b/.test(text);

/** A date Stripe sends as 00:00 UTC, as a date in UTC: in local time it would read a day early west of UTC. */
export const formatAvailableOn = (unixSeconds: number, locale: string = DATE_LOCALE): string =>
  unixSeconds
    ? new Intl.DateTimeFormat(locale, {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone: STRIPE_DATE_TIME_ZONE,
      }).format(unixSeconds * 1000)
    : "";

export const toBalanceTransactionViewModel = (transaction: BalanceTransactionSource): BalanceTransactionViewModel => {
  const { currency } = transaction;
  const typeLabel = humanize(transaction.type);
  const description = transaction.description || undefined;
  const label = description && !isShouting(description) ? description : typeLabel;
  return {
    id: transaction.id,
    title: transaction.amount !== 0 ? signed(transaction.amount, currency) : typeLabel,
    subtitle: transaction.amount !== 0 ? label : label !== typeLabel ? label : undefined,
    type: transaction.type,
    typeLabel,
    statusLabel: humanize(transaction.status),
    description: transaction.description || undefined,
    amount: signed(transaction.amount, currency),
    // Stripe reports fees as a positive number that is subtracted from the amount.
    fee: signed(transaction.fee === 0 ? 0 : -transaction.fee, currency),
    net: signed(transaction.net, currency),
    created: transaction.created,
    availableOn: transaction.available_on,
    availableOnLabel: formatAvailableOn(transaction.available_on),
    sourceId: getStripeId(transaction.source) || undefined,
  };
};

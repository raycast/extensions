import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { getStripeId, humanize } from "@src/lib/mappers/shared";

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
  title: string;
  /** Signed amount, omitted for zero-amount transactions. */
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
  sourceId?: string;
};

const signed = (amount: number, currency: string) => formatAmount(amount, currency, { signDisplay: true });

export const toBalanceTransactionViewModel = (transaction: BalanceTransactionSource): BalanceTransactionViewModel => {
  const { currency } = transaction;
  const typeLabel = humanize(transaction.type);
  return {
    id: transaction.id,
    title: transaction.description || typeLabel,
    subtitle: transaction.amount !== 0 ? signed(transaction.amount, currency) : undefined,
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
    sourceId: getStripeId(transaction.source) || undefined,
  };
};

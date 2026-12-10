import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { formatAddress, getStripeId, humanize } from "@src/lib/mappers/shared";

type ChargeCard = Pick<
  Stripe.Charge.PaymentMethodDetails.Card,
  "brand" | "last4" | "exp_month" | "exp_year" | "country"
>;

/** The fields of a `Stripe.Charge` the Charges view reads. Any `Stripe.Charge` satisfies it. */
export type ChargeSource = Pick<
  Stripe.Charge,
  | "id"
  | "amount"
  | "amount_captured"
  | "captured"
  | "amount_refunded"
  | "currency"
  | "status"
  | "refunded"
  | "disputed"
  | "description"
  | "created"
  | "billing_details"
  | "payment_intent"
  | "customer"
  | "receipt_url"
> & { payment_method_details: { card?: ChargeCard | null } | null };

/** Drives the list icon: the most important fact about the charge. */
export type ChargeKind = "refunded" | "disputed" | "succeeded" | "failed" | "other";
/** Section the charge is listed under. */
export type ChargeGroup = "disputed" | "failed" | "refunded" | "succeeded" | "other";
export type RefundState = "none" | "partial" | "full";

export type ChargeViewModel = {
  id: string;
  /** The amount: the list shows the detail panel, so the row leads with what tells charges apart. */
  title: string;
  /** Description, else the billing name or email, else the status. */
  subtitle: string;
  /** Tooltip of the row icon, e.g. "Disputed" or "Partially Refunded": the row has no room for a tag. */
  iconTooltip: string;
  kind: ChargeKind;
  group: ChargeGroup;
  succeeded: boolean;
  /** "Succeeded", or "Succeeded · Fully Refunded" when the whole amount was refunded. */
  statusLabel: string;
  disputed: boolean;
  refundState: RefundState;
  description?: string;
  created: number;
  amount: string;
  /** Set when anything was refunded. */
  refundedAmount?: string;
  /** Set for succeeded charges that are uncaptured or captured for a different amount. */
  capturedAmount?: string;
  card?: { label: string; expires?: string; country?: string };
  billing: { name?: string; email?: string; address?: string };
  paymentIntentId?: string;
  customerId?: string;
  receiptUrl?: string;
  /** Dashboard path below the environment's base URL: the payment intent's page, else the charge's own. */
  dashboardPath: string;
};

const getRefundState = (charge: ChargeSource): RefundState => {
  if (charge.refunded) return "full";
  return charge.amount_refunded > 0 ? "partial" : "none";
};

const getKind = (charge: ChargeSource): ChargeKind => {
  if (charge.refunded) return "refunded";
  if (charge.disputed) return "disputed";
  if (charge.status === "succeeded") return "succeeded";
  if (charge.status === "failed") return "failed";
  return "other";
};

const getGroup = (charge: ChargeSource): ChargeGroup => {
  if (charge.disputed) return "disputed";
  if (charge.status === "failed") return "failed";
  // Fully refunded only: a partially refunded charge is still a successful payment.
  if (charge.refunded) return "refunded";
  if (charge.status === "succeeded") return "succeeded";
  return "other";
};

const getIconTooltip = (charge: ChargeSource, refundState: RefundState): string => {
  const parts = [humanize(charge.status)];
  if (charge.disputed) parts.unshift("Disputed");
  if (refundState === "full") parts.push("Fully Refunded");
  if (refundState === "partial") parts.push("Partially Refunded");
  return parts.join(" · ");
};

/**
 * Captured amount, only when it tells something: a succeeded charge that is not captured yet or was captured
 * for a different amount. Failed charges always report `amount_captured: 0`, which is not worth showing.
 */
const getCapturedAmount = (charge: ChargeSource): string | undefined =>
  charge.status === "succeeded" && (charge.captured === false || charge.amount_captured !== charge.amount)
    ? formatAmount(charge.amount_captured, charge.currency)
    : undefined;

export const toChargeViewModel = (charge: ChargeSource): ChargeViewModel => {
  const amount = formatAmount(charge.amount, charge.currency);
  const refundState = getRefundState(charge);
  const billing = charge.billing_details;
  const card = charge.payment_method_details?.card ?? undefined;
  const customerName = billing.name || billing.email;
  const paymentIntentId = getStripeId(charge.payment_intent) || undefined;

  return {
    id: charge.id,
    title: amount,
    subtitle: charge.description || customerName || humanize(charge.status),
    iconTooltip: getIconTooltip(charge, refundState),
    kind: getKind(charge),
    group: getGroup(charge),
    succeeded: charge.status === "succeeded",
    statusLabel: `${humanize(charge.status)}${refundState === "full" ? " · Fully Refunded" : ""}`,
    disputed: charge.disputed,
    refundState,
    description: charge.description || undefined,
    created: charge.created,
    amount,
    refundedAmount: charge.amount_refunded > 0 ? formatAmount(charge.amount_refunded, charge.currency) : undefined,
    capturedAmount: getCapturedAmount(charge),
    card: card
      ? {
          label: `${humanize(card.brand ?? "")} •••• ${card.last4 ?? ""}`.trim(),
          expires: card.exp_month && card.exp_year ? `${card.exp_month}/${card.exp_year}` : undefined,
          country: card.country || undefined,
        }
      : undefined,
    billing: {
      name: billing.name || undefined,
      email: billing.email || undefined,
      address: formatAddress(billing.address) || undefined,
    },
    paymentIntentId,
    customerId: getStripeId(charge.customer) || undefined,
    receiptUrl: charge.receipt_url || undefined,
    dashboardPath: `payments/${paymentIntentId ?? charge.id}`,
  };
};

export type ChargeSection = { group: ChargeGroup; title: string; charges: ChargeViewModel[] };

const GROUP_TITLES: Record<ChargeGroup, string> = {
  disputed: "Disputed",
  failed: "Failed",
  refunded: "Refunded",
  succeeded: "Successful",
  other: "Other",
};
const GROUP_ORDER: ChargeGroup[] = ["disputed", "failed", "refunded", "succeeded", "other"];

/** Non-empty sections in display order, titled with their item count. */
export const groupCharges = (charges: ChargeViewModel[]): ChargeSection[] =>
  GROUP_ORDER.map((group) => {
    const items = charges.filter((charge) => charge.group === group);
    return { group, title: `${GROUP_TITLES[group]} (${items.length})`, charges: items };
  }).filter((section) => section.charges.length > 0);

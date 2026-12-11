import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { getStripeId, metadataEntries } from "@src/lib/mappers/shared";

/** The fields of a `Stripe.PaymentIntent` the Payment Intents view reads. Any `Stripe.PaymentIntent` satisfies it. */
export type PaymentIntentSource = Pick<
  Stripe.PaymentIntent,
  | "id"
  | "amount"
  | "amount_received"
  | "amount_capturable"
  | "currency"
  | "status"
  | "description"
  | "created"
  | "canceled_at"
  | "customer"
  | "payment_method"
  | "metadata"
> & { last_payment_error?: { message?: string } | null; receipt_email?: string | null };

export type PaymentIntentGroup = "action_required" | "processing" | "succeeded" | "canceled" | "other";

export type PaymentIntentViewModel = {
  id: string;
  /** The amount: the list shows the detail panel, so the row leads with what tells payments apart. */
  title: string;
  /** Description, else the status. The status itself is the row icon's tooltip. */
  subtitle: string;
  status: Stripe.PaymentIntent.Status;
  statusLabel: string;
  group: PaymentIntentGroup;
  description?: string;
  amount: string;
  receivedAmount?: string;
  capturableAmount?: string;
  created: number;
  canceledAt?: number;
  paymentMethodId?: string;
  customerId?: string;
  /** Message of the last failed payment attempt, e.g. "Your card was declined." */
  lastError?: string;
  metadata: Array<[string, string]>;
};

const STATUS_LABELS: Record<string, string> = {
  succeeded: "Completed",
  processing: "Processing",
  requires_payment_method: "Awaiting Payment",
  requires_confirmation: "Needs Confirmation",
  requires_action: "Action Required",
  requires_capture: "Ready to Capture",
  canceled: "Canceled",
};

const ACTION_REQUIRED_STATUSES = new Set([
  "requires_payment_method",
  "requires_confirmation",
  "requires_action",
  "requires_capture",
]);

/** Human-readable status, e.g. "requires_capture" -> "Ready to Capture". Unknown statuses pass through. */
export const getPaymentIntentStatusLabel = (status: string): string => STATUS_LABELS[status] ?? status;

/** Whether someone (customer or merchant) has to act before the payment can complete. */
export const paymentIntentRequiresAction = (status: string): boolean => ACTION_REQUIRED_STATUSES.has(status);

const getGroup = (status: string): PaymentIntentGroup => {
  if (paymentIntentRequiresAction(status)) return "action_required";
  if (status === "processing" || status === "succeeded" || status === "canceled") return status;
  return "other";
};

export const toPaymentIntentViewModel = (paymentIntent: PaymentIntentSource): PaymentIntentViewModel => {
  const { currency } = paymentIntent;
  const statusLabel = getPaymentIntentStatusLabel(paymentIntent.status);
  return {
    id: paymentIntent.id,
    title: formatAmount(paymentIntent.amount, currency),
    subtitle: paymentIntent.description || paymentIntent.receipt_email || "",
    status: paymentIntent.status,
    statusLabel,
    group: getGroup(paymentIntent.status),
    description: paymentIntent.description || undefined,
    amount: formatAmount(paymentIntent.amount, currency),
    receivedAmount:
      paymentIntent.amount_received > 0 ? formatAmount(paymentIntent.amount_received, currency) : undefined,
    capturableAmount:
      paymentIntent.amount_capturable > 0 ? formatAmount(paymentIntent.amount_capturable, currency) : undefined,
    created: paymentIntent.created,
    canceledAt: paymentIntent.canceled_at ?? undefined,
    paymentMethodId: getStripeId(paymentIntent.payment_method) || undefined,
    customerId: getStripeId(paymentIntent.customer) || undefined,
    lastError: paymentIntent.last_payment_error?.message || undefined,
    metadata: metadataEntries(paymentIntent.metadata),
  };
};

export type PaymentIntentSection = {
  group: PaymentIntentGroup;
  title: string;
  paymentIntents: PaymentIntentViewModel[];
};

const GROUP_TITLES: Record<PaymentIntentGroup, string> = {
  action_required: "Action Required",
  processing: "Processing",
  succeeded: "Completed",
  canceled: "Canceled",
  other: "Other",
};
const GROUP_ORDER: PaymentIntentGroup[] = ["action_required", "processing", "succeeded", "canceled", "other"];

/** Non-empty sections in display order, titled with their item count. */
export const groupPaymentIntents = (paymentIntents: PaymentIntentViewModel[]): PaymentIntentSection[] =>
  GROUP_ORDER.map((group) => {
    const items = paymentIntents.filter((paymentIntent) => paymentIntent.group === group);
    return { group, title: `${GROUP_TITLES[group]} (${items.length})`, paymentIntents: items };
  }).filter((section) => section.paymentIntents.length > 0);

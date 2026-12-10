import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { humanize, isRecord, metadataEntries } from "@src/lib/mappers/shared";

/** The fields of a `Stripe.Event` the Events view reads. Any `Stripe.Event` satisfies it. */
export type EventSource = Pick<Stripe.Event, "id" | "type" | "created" | "livemode"> & {
  request?: { id: string | null } | null;
  /** The event payload. Its shape depends on the event type, so it is read with type guards. */
  data: { object: unknown };
};

export type EventCategory =
  | "payment"
  | "customer"
  | "subscription"
  | "payout"
  | "dispute"
  | "refund"
  | "account"
  | "balance"
  | "product"
  | "mandate"
  | "setup_intent"
  | "source"
  | "other";

/**
 * Event type prefixes per category, as dot-separated segments of real Stripe event types. More specific
 * prefixes win, e.g. "charge.dispute.created" is a dispute, not a payment, and "customer.subscription.updated"
 * is a subscription, not a customer.
 */
export const CATEGORY_PREFIXES: ReadonlyArray<readonly [EventCategory, readonly string[]]> = [
  ["payment", ["charge", "payment_intent", "payment_method", "checkout", "payment_link"]],
  ["customer", ["customer"]],
  ["subscription", ["customer.subscription", "subscription_schedule", "invoice", "invoiceitem"]],
  ["payout", ["payout", "transfer", "topup"]],
  ["dispute", ["charge.dispute"]],
  ["refund", ["refund", "charge.refund"]],
  ["account", ["account"]],
  ["balance", ["balance"]],
  ["product", ["product", "price", "coupon", "promotion_code"]],
  ["mandate", ["mandate"]],
  ["setup_intent", ["setup_intent"]],
  ["source", ["source"]],
];

const matchesPrefix = (eventType: string, prefix: string) => eventType === prefix || eventType.startsWith(`${prefix}.`);

/**
 * Category of an event from the longest matching type prefix, e.g. "invoice.paid" -> "subscription",
 * "charge.dispute.created" -> "dispute".
 */
export const getEventCategory = (eventType: string): EventCategory => {
  let best: { category: EventCategory; length: number } | undefined;
  for (const [category, prefixes] of CATEGORY_PREFIXES) {
    for (const prefix of prefixes) {
      if (matchesPrefix(eventType, prefix) && (!best || prefix.length > best.length)) {
        best = { category, length: prefix.length };
      }
    }
  }
  return best?.category ?? "other";
};

const EVENT_TITLES: Record<string, string> = {
  "charge.succeeded": "Payment Successful",
  "charge.failed": "Payment Failed",
  "charge.captured": "Payment Captured",
  "charge.refunded": "Payment Refunded",
  "charge.updated": "Payment Updated",
  "payment_intent.succeeded": "Payment Completed",
  "payment_intent.payment_failed": "Payment Failed",
  "payment_intent.created": "Payment Started",
  "payment_intent.canceled": "Payment Canceled",
  "payment_intent.amount_capturable_updated": "Ready to Capture",
  "payment_intent.requires_action": "Needs Action",
  "payment_intent.processing": "Payment Processing",
  "customer.created": "New Customer",
  "customer.updated": "Customer Updated",
  "customer.deleted": "Customer Deleted",
  "customer.subscription.created": "New Subscription",
  "customer.subscription.updated": "Subscription Changed",
  "customer.subscription.deleted": "Subscription Ended",
  "customer.subscription.trial_will_end": "Trial Ending Soon",
  "customer.subscription.paused": "Subscription Paused",
  "customer.subscription.resumed": "Subscription Resumed",
  "invoice.created": "Invoice Created",
  "invoice.finalized": "Invoice Finalized",
  "invoice.paid": "Invoice Paid",
  "invoice.payment_failed": "Invoice Unpaid",
  "invoice.upcoming": "Upcoming Invoice",
  "payout.created": "Payout Scheduled",
  "payout.paid": "Payout Sent",
  "payout.failed": "Payout Failed",
  "payout.canceled": "Payout Canceled",
  "refund.created": "Refund Processed",
  "refund.updated": "Refund Updated",
  "refund.failed": "Refund Failed",
  "charge.dispute.created": "Dispute Opened",
  "charge.dispute.updated": "Dispute Updated",
  "charge.dispute.closed": "Dispute Resolved",
  "product.created": "Product Added",
  "product.updated": "Product Updated",
  "price.created": "Price Added",
  "price.updated": "Price Updated",
  "checkout.session.completed": "Checkout Completed",
  "checkout.session.expired": "Checkout Expired",
  "payment_method.attached": "Payment Method Added",
  "payment_method.detached": "Payment Method Removed",
  "payment_method.updated": "Payment Method Updated",
};

/** Object names shortened in fallback titles: the list row is narrow next to the detail panel. */
const SHORT_NOUNS: Record<string, string> = {
  "Payment Intent": "Payment",
  "Checkout Session": "Checkout",
};

/**
 * Human-friendly title for an event type, e.g. "invoice.paid" -> "Invoice Paid". Unknown types keep their last two
 * parts, e.g. "radar.early_fraud_warning.created" -> "Early Fraud Warning Created"; the detail shows the full type.
 */
export const getEventTitle = (eventType: string): string => {
  const known = EVENT_TITLES[eventType];
  if (known) return known;
  return eventType
    .split(".")
    .slice(-2)
    .map((part) => {
      const word = humanize(part);
      return SHORT_NOUNS[word] ?? word;
    })
    .join(" ");
};

const ACTION_REASONS: Record<string, string> = {
  "charge.failed": "Payment failed - contact customer",
  "payment_intent.payment_failed": "Payment failed - retry needed",
  "invoice.payment_failed": "Invoice unpaid - follow up",
  "charge.dispute.created": "Respond to dispute by deadline",
  "charge.dispute.funds_withdrawn": "Funds held - respond urgently",
  "customer.subscription.deleted": "Customer churned - reach out",
  "customer.subscription.trial_will_end": "Trial ending - convert customer",
  "payout.failed": "Payout failed - update banking info",
  "payout.canceled": "Payout canceled - verify details",
  "account.updated": "Review account changes",
};

/** Why an event needs attention, or undefined when it does not. */
export const getActionReason = (eventType: string): string | undefined => ACTION_REASONS[eventType];

/** What the Events view shows about the object inside an event, read with type guards. */
export type EventObjectSummary = {
  id?: string;
  /** Formatted amount; only when the object has both a numeric `amount` and a `currency`. */
  amount?: string;
  status?: string;
  customerId?: string;
  metadata: Array<[string, string]>;
};

export const summarizeEventObject = (object: unknown): EventObjectSummary => {
  if (!isRecord(object)) return { metadata: [] };
  const { id, amount, currency, status, customer, metadata } = object;
  const customerId =
    typeof customer === "string" ? customer : isRecord(customer) && typeof customer.id === "string" ? customer.id : "";
  return {
    id: typeof id === "string" ? id : undefined,
    amount: typeof amount === "number" && typeof currency === "string" ? formatAmount(amount, currency) : undefined,
    status: typeof status === "string" ? status : undefined,
    customerId: customerId || undefined,
    metadata: metadataEntries(metadata),
  };
};

const QUIET_STATUSES = new Set(["succeeded", "paid", "active"]);

export type EventViewModel = {
  id: string;
  type: string;
  title: string;
  /** Amount, else a status worth noticing. The action reason and customer are in the icon tooltip and detail. */
  subtitle: string;
  /** Tooltip of the row icon: the action reason, else the category. */
  iconTooltip: string;
  category: EventCategory;
  actionReason?: string;
  created: number;
  livemode: boolean;
  requestId?: string;
  object: EventObjectSummary;
  statusLabel?: string;
};

export const toEventViewModel = (event: EventSource): EventViewModel => {
  const object = summarizeEventObject(event.data.object);
  const actionReason = getActionReason(event.type);
  const statusLabel = object.status ? humanize(object.status) : undefined;

  const notableStatus = object.status && !QUIET_STATUSES.has(object.status) ? statusLabel : undefined;
  const category = getEventCategory(event.type);

  return {
    id: event.id,
    type: event.type,
    title: getEventTitle(event.type),
    subtitle: object.amount ?? notableStatus ?? "",
    iconTooltip: actionReason ?? CATEGORY_TITLES[category],
    category,
    actionReason,
    created: event.created,
    livemode: event.livemode,
    requestId: event.request?.id || undefined,
    object,
    statusLabel,
  };
};

const CATEGORY_TITLES: Record<EventCategory, string> = {
  payment: "Payments",
  customer: "Customers",
  subscription: "Subscriptions",
  payout: "Payouts",
  dispute: "Disputes",
  refund: "Refunds",
  account: "Accounts",
  balance: "Balance",
  product: "Products",
  mandate: "Mandates",
  setup_intent: "Setup Intents",
  source: "Sources",
  other: "Other Events",
};

const CATEGORY_ORDER: EventCategory[] = [
  "dispute",
  "payment",
  "refund",
  "customer",
  "subscription",
  "payout",
  "balance",
  "account",
  "product",
  "setup_intent",
  "mandate",
  "source",
  "other",
];

export type EventSection = { key: string; title: string; events: EventViewModel[] };

/** "Action Required" first, then one section per category in a fixed order; empty sections are dropped. */
export const groupEvents = (events: EventViewModel[]): EventSection[] => {
  const actionRequired = events.filter((event) => event.actionReason);
  const sections: EventSection[] = [
    { key: "action_required", title: `Action Required (${actionRequired.length})`, events: actionRequired },
  ];
  for (const category of CATEGORY_ORDER) {
    const items = events.filter((event) => !event.actionReason && event.category === category);
    sections.push({ key: category, title: `${CATEGORY_TITLES[category]} (${items.length})`, events: items });
  }
  return sections.filter((section) => section.events.length > 0);
};

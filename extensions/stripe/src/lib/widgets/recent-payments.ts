import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { redactSecrets } from "@src/lib/redact-secrets";
import { toChargeViewModel, type ChargeSource } from "@src/lib/mappers/charges";
import { WIDGET_MAX_ITEMS } from "@src/lib/widgets/constants";
import { classifyWidgetError } from "@src/lib/widgets/errors";
import type { ListPage } from "@src/lib/widgets/list";
import { hasFields, isArrayOf } from "@src/lib/widgets/scoped-cache";
import { getStaleProps } from "@src/lib/widgets/stale";
import { ENVIRONMENT_LABELS, type WidgetTarget } from "@src/lib/widgets/target";
import { formatDayMonth, getLocalTimeZone, wallClock } from "@src/lib/widgets/time";

/**
 * The Recent Payments widget: the latest charges of one account, newest first, one request per refresh. No Raycast
 * imports here, so this module is unit tested.
 *
 * Status comes from the Charges command's mapper (`toChargeViewModel`), so the widget and the command agree on what is
 * refunded, disputed or failed. The customer is the expanded Customer's name or email when the key may read customers,
 * else what the charge itself carries (billing name, billing email, receipt email), else a short description.
 */

/** The fields of a `Stripe.Charge` the widget reads. Any `Stripe.Charge` satisfies it. */
export type RecentChargeSource = ChargeSource & Pick<Stripe.Charge, "receipt_email">;

export type RecentPaymentsClient = {
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<RecentChargeSource>> };
};

/** What the status icon shows. Precedence follows the Charges command: refunded, disputed, then the charge status. */
export type PaymentStatus =
  "refunded" | "disputed" | "failed" | "pending" | "partially-refunded" | "uncaptured" | "succeeded" | "other";

/** One payment as cached: only what the card shows. */
export type RecentPayment = {
  id: string;
  amount: number;
  currency: string;
  /** Unix seconds. */
  created: number;
  status: PaymentStatus;
  /** "Succeeded · Partially Refunded": the icon's tooltip, without the card. */
  statusLabel: string;
  /** Customer name or email, billing name or email, receipt email, else a short description. */
  customer?: string;
  /** "Visa •••• 4242": brand and last four digits only. */
  card?: string;
  /** Below the Dashboard's base URL: the payment intent's page, else the charge's. */
  dashboardPath: string;
};

export type RecentPayments = { payments: RecentPayment[] };

/** Longest description shown in place of a customer. */
export const MAX_DESCRIPTION_LENGTH = 40;

const cut = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Trimmed text, or undefined when blank. Free text Stripe stores for the merchant is redacted: a pasted key never shows. */
const clean = (value: string | null | undefined): string | undefined => {
  const text = value?.trim();
  return text ? redactSecrets(text) : undefined;
};

const getStatus = (charge: RecentChargeSource): PaymentStatus => {
  if (charge.refunded) return "refunded";
  if (charge.disputed) return "disputed";
  if (charge.status === "failed") return "failed";
  if (charge.status === "pending") return "pending";
  if (charge.status !== "succeeded") return "other";
  if (charge.amount_refunded > 0) return "partially-refunded";
  if (charge.captured === false) return "uncaptured";
  return "succeeded";
};

/** Name or email of the expanded customer; an id or a deleted customer has neither. */
const customerName = (customer: RecentChargeSource["customer"]): string | undefined => {
  if (!customer || typeof customer === "string" || ("deleted" in customer && customer.deleted)) return undefined;
  const c = customer as Pick<Stripe.Customer, "name" | "email">;
  return clean(c.name) ?? clean(c.email);
};

export const describeCustomer = (charge: RecentChargeSource): string | undefined => {
  const description = clean(charge.description);
  return (
    customerName(charge.customer) ??
    clean(charge.billing_details?.name) ??
    clean(charge.billing_details?.email) ??
    clean(charge.receipt_email) ??
    (description ? cut(description, MAX_DESCRIPTION_LENGTH) : undefined)
  );
};

export const toRecentPayment = (charge: RecentChargeSource): RecentPayment => {
  const view = toChargeViewModel(charge);
  const status = getStatus(charge);
  return {
    id: charge.id,
    amount: charge.amount,
    currency: charge.currency,
    created: charge.created,
    status,
    statusLabel: status === "uncaptured" ? `${view.iconTooltip} · Uncaptured` : view.iconTooltip,
    customer: describeCustomer(charge),
    card: view.card?.label || undefined,
    dashboardPath: view.dashboardPath,
  };
};

/**
 * The latest {@link WIDGET_MAX_ITEMS} charges, newest first, in one request. The customer is expanded; a restricted
 * key that may read charges but not customers gets a permission error for that, so the request is repeated once
 * without the expansion. Any other error is thrown.
 */
export const loadRecentPayments = async (client: RecentPaymentsClient): Promise<RecentPayments> => {
  let page: ListPage<RecentChargeSource>;
  try {
    page = await client.charges.list({ limit: WIDGET_MAX_ITEMS, expand: ["data.customer"] });
  } catch (error) {
    if (classifyWidgetError(error) !== "permission") throw error;
    page = await client.charges.list({ limit: WIDGET_MAX_ITEMS });
  }
  const payments = page.data
    .map(toRecentPayment)
    // Stripe lists newest first; sort anyway (stable), so the card never depends on it.
    .sort((a, b) => b.created - a.created)
    .slice(0, WIDGET_MAX_ITEMS);
  return { payments };
};

const PAYMENT_STATUSES = new Set<string>([
  "refunded",
  "disputed",
  "failed",
  "pending",
  "partially-refunded",
  "uncaptured",
  "succeeded",
  "other",
]);

const isRecentPayment = (value: unknown): boolean =>
  hasFields(value, {
    id: "string",
    amount: "number",
    currency: "string",
    created: "number",
    status: "string",
    statusLabel: "string",
    dashboardPath: "string",
  }) && PAYMENT_STATUSES.has((value as { status: string }).status);

export const isRecentPayments = (value: unknown): value is RecentPayments =>
  hasFields(value, { payments: "object" }) &&
  isArrayOf<RecentPayment>(isRecentPayment)((value as { payments: unknown }).payments);

// --------------------------------------------------------------------------------------------- view

/**
 * "5m", "2h", "Mon", "Dec 3": when a payment was made, short enough for the end of a row. Calendar days count in
 * `timeZone`, so "Mon" is never today's weekday a week ago. Future times (clock skew) read "now".
 */
export const formatRelativeTime = (
  createdSeconds: number,
  now: number,
  locale?: string,
  timeZone: string = getLocalTimeZone(),
): string => {
  const seconds = Math.floor(now / 1000) - createdSeconds;
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 24 * 3600) return `${Math.floor(seconds / 3600)}h`;
  const day = (ms: number) => {
    const w = wallClock(ms, timeZone);
    return Date.UTC(w.year, w.month - 1, w.day) / (24 * 3600 * 1000);
  };
  const days = day(now) - day(createdSeconds * 1000);
  if (days < 7) return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone }).format(createdSeconds * 1000);
  return formatDayMonth(createdSeconds, locale, timeZone);
};

/** "Thu, 10 Dec 2026, 09:30": the exact time, for the tooltip. */
export const formatExactTime = (createdSeconds: number, locale?: string, timeZone?: string): string =>
  new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(createdSeconds * 1000);

export type RecentPaymentItemView = {
  id: string;
  /** The exact amount: it leads the row, so a narrow card cuts the customer, never the amount. */
  title: string;
  subtitle?: string;
  status: PaymentStatus;
  /** "Succeeded · Visa •••• 4242". */
  iconTooltip: string;
  accessories: { text: string; tooltip: string; kind: "context" | "time"; stale?: boolean }[];
  dashboardPath: string;
};

/**
 * The rows of the card. A list card has no title, so the first row also carries the environment ("Live", "Test")
 * before its time, with the account in its tooltip ("Acme GmbH · Live", plus when the data was loaded once it is
 * stale). Only the environment: "Live · Acme GmbH" would take a narrow row's room from the amount, which must never be
 * cut; the EmptyState and every problem state name the account in full.
 */
export const recentPaymentItems = (
  data: RecentPayments,
  options: {
    target: Pick<WidgetTarget, "environment" | "label">;
    now: number;
    updatedAt: number | undefined;
    refreshFailed: boolean;
    locale?: string;
    timeZone?: string;
  },
): RecentPaymentItemView[] => {
  const { target, now, updatedAt, refreshFailed, locale, timeZone } = options;
  const stale = getStaleProps({ updatedAt, widget: "recent-payments", label: target.label, now, refreshFailed });
  return data.payments.slice(0, WIDGET_MAX_ITEMS).map((payment, index) => {
    const time = {
      text: formatRelativeTime(payment.created, now, locale, timeZone),
      tooltip: formatExactTime(payment.created, locale, timeZone),
      kind: "time" as const,
    };
    const context = {
      text: ENVIRONMENT_LABELS[target.environment],
      tooltip: stale.tooltip,
      kind: "context" as const,
      stale: !!stale.isStale,
    };
    return {
      id: payment.id,
      title: formatAmount(payment.amount, payment.currency),
      subtitle: payment.customer,
      status: payment.status,
      iconTooltip: [payment.statusLabel, payment.card].filter(Boolean).join(" · "),
      accessories: index === 0 ? [context, time] : [time],
      dashboardPath: payment.dashboardPath,
    };
  });
};

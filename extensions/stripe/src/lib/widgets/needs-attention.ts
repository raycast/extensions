import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { redactSecrets } from "@src/lib/redact-secrets";
import {
  DISPUTE_MAX_PAGES,
  DISPUTE_URGENT_HOURS,
  WIDGET_DAY_MAX_PAGES,
  FAILED_CHARGE_LOOKBACK_HOURS,
  FAILED_PAYOUT_LOOKBACK_DAYS,
} from "@src/lib/widgets/constants";
import { formatCount, listCapped, type ListPage } from "@src/lib/widgets/list";
import { hasFields, isArrayOf } from "@src/lib/widgets/scoped-cache";
import { daysAgo, formatAgo, formatDueIn, hoursAgo } from "@src/lib/widgets/time";

/**
 * The Needs Attention widget's rows. No Raycast imports here, so this module is unit tested.
 *
 * - Open disputes: status `needs_response` or `warning_needs_response`, soonest evidence deadline first. Stripe can't
 *   filter disputes by status, so the newest disputes are read (up to `DISPUTE_MAX_PAGES` pages) and filtered here.
 * - Failed payouts: status `failed`, created in the last 30 days, newest first.
 * - Past-due subscriptions: status `past_due`, newest first.
 * - Failed payments: one row counting charges with status `failed` created in the last 24 hours.
 *
 * Any list that hits its page cap may hide more: the card then ends with a "More in Dashboard" row and counts "N+",
 * and never says "All Clear".
 */

export type DisputeSource = Pick<Stripe.Dispute, "id" | "amount" | "currency" | "status" | "reason" | "created"> & {
  evidence_details: Pick<Stripe.Dispute.EvidenceDetails, "due_by"> | null;
};
export type PayoutSource = Pick<
  Stripe.Payout,
  "id" | "amount" | "currency" | "status" | "created" | "arrival_date" | "failure_code"
>;
type CustomerRef = string | Pick<Stripe.Customer, "id" | "name" | "email"> | Pick<Stripe.DeletedCustomer, "id">;
export type SubscriptionSource = Pick<Stripe.Subscription, "id" | "status" | "created" | "currency"> & {
  customer: CustomerRef;
};
export type ChargeSource = Pick<Stripe.Charge, "id" | "status" | "created">;

export type NeedsAttentionClient = {
  disputes: { list(params: Stripe.DisputeListParams): Promise<ListPage<DisputeSource>> };
  payouts: { list(params: Stripe.PayoutListParams): Promise<ListPage<PayoutSource>> };
  subscriptions: { list(params: Stripe.SubscriptionListParams): Promise<ListPage<SubscriptionSource>> };
  charges: { list(params: Stripe.ChargeListParams): Promise<ListPage<ChargeSource>> };
};

export type AttentionTone = "red" | "orange" | "secondary";
export type AttentionKind = "dispute" | "payout" | "subscription" | "failed-charges" | "more";

/** One row, already formatted, so the cached payload is just what the card shows. */
export type AttentionRow = {
  id: string;
  kind: AttentionKind;
  title: string;
  subtitle?: string;
  accessory?: string;
  /** Says in full what the row is, on hovering its icon. */
  tooltip: string;
  tone: AttentionTone;
  /** Dashboard path, e.g. "disputes/dp_123". */
  path: string;
  query?: Record<string, string>;
  /** How many items the row stands for, if not one: "more" rows, or a failed payments row that couldn't count. */
  hidden?: number;
  /** A list behind the row hit its page cap: there may be more than it says. */
  truncated?: boolean;
};

/** Which lists hit their page cap: rows built from them may be incomplete. */
export type AttentionTruncation = { disputes: boolean; payouts: boolean; subscriptions: boolean };

export type NeedsAttentionInput = {
  disputes: readonly DisputeSource[];
  failedPayouts: readonly PayoutSource[];
  pastDueSubscriptions: readonly SubscriptionSource[];
  failedCharges: { count: number; truncated: boolean };
  truncated?: AttentionTruncation;
};

const OPEN_DISPUTE_STATUSES = new Set(["needs_response", "warning_needs_response"]);

const humanize = (value: string | null | undefined): string => {
  if (!value) return "";
  const text = value.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const customerName = (customer: CustomerRef): string => {
  if (typeof customer === "string") return customer;
  if ("name" in customer || "email" in customer) {
    const c = customer as Pick<Stripe.Customer, "id" | "name" | "email">;
    return c.name || c.email || c.id;
  }
  return customer.id;
};

export const disputeRows = (disputes: readonly DisputeSource[], now: Date): AttentionRow[] =>
  disputes
    .filter((d) => OPEN_DISPUTE_STATUSES.has(d.status))
    .sort((a, b) => {
      const due = (d: DisputeSource) => d.evidence_details?.due_by ?? Number.POSITIVE_INFINITY;
      return due(a) - due(b) || b.created - a.created;
    })
    .map((d) => {
      const dueBy = d.evidence_details?.due_by ?? null;
      const urgent = dueBy !== null && dueBy - now.getTime() / 1000 < DISPUTE_URGENT_HOURS * 3600;
      return {
        id: d.id,
        kind: "dispute",
        title: formatAmount(d.amount, d.currency),
        subtitle: humanize(d.reason) || "Dispute",
        accessory: dueBy === null ? "respond" : formatDueIn(dueBy, now),
        tooltip: ["Dispute needs a response", humanize(d.reason)].filter(Boolean).join(" · "),
        tone: urgent ? "red" : "orange",
        path: `disputes/${d.id}`,
      };
    });

export const failedPayoutRows = (payouts: readonly PayoutSource[], now: Date): AttentionRow[] => {
  const since = daysAgo(now, FAILED_PAYOUT_LOOKBACK_DAYS);
  return payouts
    .filter((p) => p.status === "failed" && p.created >= since)
    .sort((a, b) => b.created - a.created)
    .map((p) => ({
      id: p.id,
      kind: "payout",
      title: formatAmount(p.amount, p.currency),
      subtitle: "Payout failed",
      accessory: formatAgo(p.created, now),
      // Failure codes are Stripe enums; redacted anyway, as nothing shown may ever carry a key.
      tooltip: ["Payout failed", redactSecrets(humanize(p.failure_code))].filter(Boolean).join(" · "),
      tone: "red",
      path: `payouts/${p.id}`,
    }));
};

export const pastDueRows = (subscriptions: readonly SubscriptionSource[]): AttentionRow[] =>
  subscriptions
    .filter((s) => s.status === "past_due")
    .sort((a, b) => b.created - a.created)
    .map((s) => ({
      id: s.id,
      kind: "subscription",
      title: redactSecrets(customerName(s.customer)),
      subtitle: "Past due",
      tooltip: "Subscription past due: the latest invoice wasn't paid",
      tone: "orange",
      path: `subscriptions/${s.id}`,
    }));

export const failedChargesRow = (failed: { count: number; truncated: boolean }): AttentionRow | undefined => {
  if (failed.count === 0 && !failed.truncated) return undefined;
  const base = {
    id: "failed-charges",
    kind: "failed-charges" as const,
    tone: "red" as const,
    path: "payments",
    query: { status: "failed" },
  };
  if (failed.count === 0) {
    // Not every charge of the last 24 hours could be read: there may be failed ones the card didn't see.
    return {
      ...base,
      title: "Failed Payments",
      subtitle: "Check in Dashboard",
      tooltip: `Too many charges in the last ${FAILED_CHARGE_LOOKBACK_HOURS} hours to check them all`,
      tone: "secondary",
      hidden: 0,
      truncated: true,
    };
  }
  return {
    ...base,
    title: `${formatCount(failed.count, failed.truncated)} Failed ${failed.count === 1 ? "Payment" : "Payments"}`,
    subtitle: `Last ${FAILED_CHARGE_LOOKBACK_HOURS}h`,
    tooltip: `Charges that failed in the last ${FAILED_CHARGE_LOOKBACK_HOURS} hours${failed.truncated ? " (at least)" : ""}`,
    ...(failed.truncated ? { truncated: true } : {}),
  };
};

/** The Dashboard page for a "more" row: the one list that may hide more, else the Dashboard home. */
const morePath = (truncation: AttentionTruncation | undefined, hiddenKinds: Set<AttentionKind>) => {
  const kinds = new Set(hiddenKinds);
  if (truncation?.disputes) kinds.add("dispute");
  if (truncation?.payouts) kinds.add("payout");
  if (truncation?.subscriptions) kinds.add("subscription");
  if (kinds.size !== 1) return { path: "" };
  const [kind] = kinds;
  if (kind === "dispute") return { path: "disputes" };
  if (kind === "payout") return { path: "payouts", query: { status: "failed" } };
  return { path: "subscriptions", query: { status: "past_due" } };
};

/**
 * All rows in order (disputes, failed payouts, past-due subscriptions, then the failed payments count), at most
 * `maxRows`. The failed payments row always keeps its place; if detail rows don't fit, or a list hit its page cap,
 * the last slot becomes "N More" / "More in Dashboard", so the card never silently drops anything.
 */
export const buildAttentionRows = (input: NeedsAttentionInput, now: Date, maxRows: number): AttentionRow[] => {
  const details = [
    ...disputeRows(input.disputes, now),
    ...failedPayoutRows(input.failedPayouts, now),
    ...pastDueRows(input.pastDueSubscriptions),
  ];
  const summary = failedChargesRow(input.failedCharges);
  const truncated = !!input.truncated && Object.values(input.truncated).some(Boolean);
  const room = Math.max(0, maxRows - (summary ? 1 : 0));
  if (details.length <= room && !truncated) return summary ? [...details, summary] : details;

  const shown = details.length < room ? details : details.slice(0, Math.max(0, room - 1));
  const hiddenRows = details.slice(shown.length);
  const hidden = hiddenRows.length;
  const more: AttentionRow = {
    id: "more",
    kind: "more",
    title: hidden > 0 ? `${hidden}${truncated ? "+" : ""} More` : "More in Dashboard",
    subtitle: hidden > 0 ? "In the Dashboard" : "Not all checked",
    tooltip: truncated
      ? `${hidden > 0 ? `${hidden} more items, and maybe others: ` : ""}too many to check in one refresh`
      : `${hidden} more items need attention`,
    hidden,
    ...(truncated ? { truncated: true } : {}),
    tone: "secondary",
    ...morePath(input.truncated, new Set(hiddenRows.map((r) => r.kind))),
  };
  return [...shown, ...(room > 0 ? [more] : []), ...(summary ? [summary] : [])];
};

/** Reads everything the card needs, each list capped. */
export const loadNeedsAttention = async (client: NeedsAttentionClient, now: Date): Promise<NeedsAttentionInput> => {
  const [disputes, failedPayouts, pastDue, recentCharges] = await Promise.all([
    listCapped<DisputeSource>((page) => client.disputes.list(page), { maxPages: DISPUTE_MAX_PAGES }),
    listCapped<PayoutSource>((page) =>
      client.payouts.list({ ...page, status: "failed", created: { gte: daysAgo(now, FAILED_PAYOUT_LOOKBACK_DAYS) } }),
    ),
    listCapped<SubscriptionSource>((page) =>
      client.subscriptions.list({ ...page, status: "past_due", expand: ["data.customer"] }),
    ),
    listCapped<ChargeSource>(
      (page) => client.charges.list({ ...page, created: { gte: hoursAgo(now, FAILED_CHARGE_LOOKBACK_HOURS) } }),
      { maxPages: WIDGET_DAY_MAX_PAGES },
    ),
  ]);
  return {
    disputes: disputes.items,
    failedPayouts: failedPayouts.items,
    pastDueSubscriptions: pastDue.items,
    failedCharges: {
      count: recentCharges.items.filter((c) => c.status === "failed").length,
      truncated: recentCharges.truncated,
    },
    truncated: {
      disputes: disputes.truncated,
      payouts: failedPayouts.truncated,
      subscriptions: pastDue.truncated,
    },
  };
};

/** How many things need attention in `rows`: one per row, or what a row says it stands for (`hidden`). */
export const countAttentionItems = (rows: readonly AttentionRow[]): number =>
  rows.reduce((sum, row) => sum + (row.hidden ?? 1), 0);

/** Whether some list behind `rows` hit its page cap, so the count is a lower bound. */
export const isAttentionTruncated = (rows: readonly AttentionRow[]): boolean => rows.some((row) => row.truncated);

/** "3 to review", "3+ to review" when a list hit its cap. */
export const formatAttentionCount = (rows: readonly AttentionRow[]): string =>
  `${formatCount(countAttentionItems(rows), isAttentionTruncated(rows))} to review`;

/** Minimal shape check for cached rows. */
export const isAttentionRows = isArrayOf<AttentionRow>((row) =>
  hasFields(row, { id: "string", kind: "string", title: "string", tooltip: "string", tone: "string", path: "string" }),
);

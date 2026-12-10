import type Stripe from "stripe";
import { formatAmount } from "@src/lib/money";
import { redactSecrets } from "@src/lib/redact-secrets";
import {
  DISPUTE_URGENT_HOURS,
  FAILED_CHARGE_LOOKBACK_HOURS,
  FAILED_PAYOUT_LOOKBACK_DAYS,
} from "@src/lib/widgets/constants";
import { formatCount, listCapped, type ListPage } from "@src/lib/widgets/list";
import { daysAgo, formatAgo, formatDueIn, hoursAgo } from "@src/lib/widgets/time";

/**
 * The Needs Attention widget's rows. No Raycast imports here, so this module is unit tested.
 *
 * - Open disputes: status `needs_response` or `warning_needs_response`, soonest evidence deadline first.
 * - Failed payouts: status `failed`, created in the last 30 days, newest first.
 * - Past-due subscriptions: status `past_due`, newest first.
 * - Failed payments: one row counting charges with status `failed` created in the last 24 hours.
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
  /** "more" rows: how many items they stand for. */
  hidden?: number;
};

export type NeedsAttentionInput = {
  disputes: readonly DisputeSource[];
  failedPayouts: readonly PayoutSource[];
  pastDueSubscriptions: readonly SubscriptionSource[];
  failedCharges: { count: number; truncated: boolean };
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

export const failedChargesRow = (failed: { count: number; truncated: boolean }): AttentionRow | undefined =>
  failed.count === 0
    ? undefined
    : {
        id: "failed-charges",
        kind: "failed-charges",
        title: `${formatCount(failed.count, failed.truncated)} Failed ${failed.count === 1 ? "Payment" : "Payments"}`,
        subtitle: `Last ${FAILED_CHARGE_LOOKBACK_HOURS}h`,
        tooltip: `Charges that failed in the last ${FAILED_CHARGE_LOOKBACK_HOURS} hours`,
        tone: "red",
        path: "payments",
        query: { status: "failed" },
      };

/**
 * All rows in order (disputes, failed payouts, past-due subscriptions, then the failed payments count), at most
 * `maxRows`. The failed payments row always keeps its place; if detail rows don't fit, the last slot becomes
 * "N more", so the card never silently drops anything.
 */
export const buildAttentionRows = (input: NeedsAttentionInput, now: Date, maxRows: number): AttentionRow[] => {
  const details = [
    ...disputeRows(input.disputes, now),
    ...failedPayoutRows(input.failedPayouts, now),
    ...pastDueRows(input.pastDueSubscriptions),
  ];
  const summary = failedChargesRow(input.failedCharges);
  const room = Math.max(0, maxRows - (summary ? 1 : 0));
  if (details.length <= room) return summary ? [...details, summary] : details;

  const shown = details.slice(0, Math.max(0, room - 1));
  const hidden = details.length - shown.length;
  const more: AttentionRow = {
    id: "more",
    kind: "more",
    title: `${hidden} More`,
    subtitle: "In the Dashboard",
    tooltip: `${hidden} more items need attention`,
    hidden,
    tone: "secondary",
    path: "",
  };
  return [...shown, ...(room > 0 ? [more] : []), ...(summary ? [summary] : [])];
};

/** Reads everything the card needs, each list capped. */
export const loadNeedsAttention = async (client: NeedsAttentionClient, now: Date): Promise<NeedsAttentionInput> => {
  const [disputes, failedPayouts, pastDue, recentCharges] = await Promise.all([
    listCapped<DisputeSource>((page) => client.disputes.list(page)),
    listCapped<PayoutSource>((page) =>
      client.payouts.list({ ...page, status: "failed", created: { gte: daysAgo(now, FAILED_PAYOUT_LOOKBACK_DAYS) } }),
    ),
    listCapped<SubscriptionSource>((page) =>
      client.subscriptions.list({ ...page, status: "past_due", expand: ["data.customer"] }),
    ),
    listCapped<ChargeSource>((page) =>
      client.charges.list({ ...page, created: { gte: hoursAgo(now, FAILED_CHARGE_LOOKBACK_HOURS) } }),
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
  };
};

/** How many things need attention in `rows`: one per row, and a "more" row counts what it stands for. */
export const countAttentionItems = (rows: readonly AttentionRow[]): number =>
  rows.reduce((sum, row) => sum + (row.kind === "more" ? (row.hidden ?? 0) : 1), 0);

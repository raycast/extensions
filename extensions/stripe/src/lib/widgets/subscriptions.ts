import type Stripe from "stripe";
import { PERIOD_MAX_PAGES } from "@src/lib/widgets/constants";
import { classifyWidgetError } from "@src/lib/widgets/errors";
import { listCapped, formatCount, type ListPage } from "@src/lib/widgets/list";
import { hasFields } from "@src/lib/widgets/scoped-cache";
import { getLocalTimeZone, startOfPeriod, WIDGET_PERIODS, type WidgetPeriod } from "@src/lib/widgets/time";
import type { StatView } from "@src/lib/widgets/view";
import { PERIOD_LABELS } from "@src/lib/widgets/volume";

/**
 * The Subscriptions widget's numbers. No Raycast imports here, so this module is unit tested.
 *
 * Counts only, for the period to date (local time, see `startOfPeriod`); no MRR, which Stripe's API doesn't report:
 * - New: subscriptions created since the start of the period (`subscriptions.list`, `status: "all"`), except those
 *   still `incomplete` or `incomplete_expired`: their first payment never succeeded, so they never started. Trials
 *   count (a trial is a started subscription), and so does one created and ended in the same period (it also counts
 *   as cancelled, so the net change is 0).
 * - Cancelled: subscriptions that ended in the period. The list endpoint can't filter by `ended_at`, so these are the
 *   `customer.subscription.deleted` events created in the period, one per subscription, except for subscriptions that
 *   expired incomplete (never started, so never new either).
 * - Cancelling: subscriptions set to cancel in the period that haven't ended: per subscription, the latest
 *   `customer.subscription.updated` event in the period that changed whether it is scheduled to cancel
 *   (`cancel_at_period_end` or `cancel_at`, read from `data.previous_attributes`) set it, and no deleted event followed.
 *   A schedule undone in the same period doesn't count; moving the cancel date doesn't either.
 *   When the deleted events were capped, some of these may have ended already: Cancelling is then an upper bound.
 *
 * Stripe guarantees events for 30 days only. The events are still requested from the start of the period (older
 * ones Stripe returns are counted), but when the period started earlier than that, the event counts are lower bounds.
 * A key that can't read events (a restricted key without Events read access) gets New only.
 */

/** Days Stripe guarantees to return events for. */
export const EVENT_RETENTION_DAYS = 30;
const DAY_SECONDS = 24 * 60 * 60;

export type SubscriptionRow = Pick<Stripe.Subscription, "id" | "status" | "created">;

/** The fields of an event this widget reads. `data.object` is the subscription after the change. */
export type SubscriptionEvent = Pick<Stripe.Event, "id" | "created" | "type"> & {
  data: { object: unknown; previous_attributes?: unknown };
};

export type SubscriptionsClient = {
  subscriptions: { list(params: Stripe.SubscriptionListParams): Promise<ListPage<SubscriptionRow>> };
  events: { list(params: Stripe.EventListParams): Promise<ListPage<SubscriptionEvent>> };
};

/** Counts read from events; null in the summary when the key can't read events. */
export type SubscriptionEventCounts = {
  cancelled: number;
  /** The deleted events hit the page cap: cancelled is a lower bound. */
  cancelledTruncated: boolean;
  cancelling: number;
  /** The updated events hit the page cap: cancelling is a lower bound. */
  cancellingTruncated: boolean;
  /**
   * The deleted events hit the page cap while some subscriptions counted as cancelling: some of them may have ended
   * already, so cancelling is an upper bound (with `cancellingTruncated` too, it is unknown).
   */
  cancellingMayIncludeEnded: boolean;
  /**
   * Set when the period started before Stripe's 30-day event guarantee: events before this instant (unix seconds) may
   * be missing, so both counts are lower bounds.
   */
  incompleteBefore?: number;
};

/** What the Subscriptions card shows. Kept small: it is cached between refreshes. */
export type SubscriptionsSummary = {
  /** The period the numbers are for. */
  period: WidgetPeriod;
  /** Start of the period the numbers are for, unix seconds. */
  since: number;
  created: number;
  /** The subscriptions list hit the page cap: created is a lower bound. */
  createdTruncated: boolean;
  /** Null: the key can't read events, so cancellations are unknown. */
  events: SubscriptionEventCounts | null;
};

/** Statuses of subscriptions whose first payment never succeeded: they never started. */
const NEVER_STARTED = new Set<string>(["incomplete", "incomplete_expired"]);

/** Whether a subscription created in the period counts as new. */
export const isNewSubscription = (subscription: Pick<SubscriptionRow, "status">): boolean =>
  !NEVER_STARTED.has(subscription.status);

type CancelFields = { id?: unknown; status?: unknown; cancel_at_period_end?: unknown; cancel_at?: unknown };

const asRecord = (value: unknown): CancelFields & Record<string, unknown> =>
  typeof value === "object" && value !== null ? (value as CancelFields & Record<string, unknown>) : {};

const subscriptionId = (event: SubscriptionEvent): string | undefined => {
  const id = asRecord(event.data.object).id;
  return typeof id === "string" ? id : undefined;
};

const isScheduled = (fields: CancelFields): boolean =>
  fields.cancel_at_period_end === true || (typeof fields.cancel_at === "number" && fields.cancel_at > 0);

/**
 * Whether an updated event changed the subscription's cancellation schedule: "set" (now scheduled to cancel, wasn't),
 * "unset" (no longer scheduled), or undefined (unchanged, e.g. a renewal or a new cancel date).
 */
export const cancellationChange = (event: SubscriptionEvent): "set" | "unset" | undefined => {
  const after = asRecord(event.data.object);
  const previous = asRecord(event.data.previous_attributes);
  if (!("cancel_at_period_end" in previous) && !("cancel_at" in previous)) return undefined;
  const before: CancelFields = {
    cancel_at_period_end:
      "cancel_at_period_end" in previous ? previous.cancel_at_period_end : after.cancel_at_period_end,
    cancel_at: "cancel_at" in previous ? previous.cancel_at : after.cancel_at,
  };
  const was = isScheduled(before);
  const is = isScheduled(after);
  // Turning on "cancel at period end" schedules a cancellation even where `previous_attributes` doesn't list
  // `cancel_at` (Stripe sets it to the period end at the same time, but an event may report only the flag).
  if (before.cancel_at_period_end === false && after.cancel_at_period_end === true) return "set";
  if (was === is) return undefined;
  return is ? "set" : "unset";
};

/** Subscription ids that ended in the period, from `customer.subscription.deleted` events. */
export const endedSubscriptionIds = (deleted: readonly SubscriptionEvent[], since: number): Set<string> => {
  const ids = new Set<string>();
  for (const event of deleted) {
    if (event.created < since || event.type !== "customer.subscription.deleted") continue;
    const status = asRecord(event.data.object).status;
    if (typeof status === "string" && NEVER_STARTED.has(status)) continue;
    const id = subscriptionId(event);
    if (id) ids.add(id);
  }
  return ids;
};

/** Subscriptions whose latest schedule change in the period set them to cancel, and that haven't ended. */
export const countCancelling = (
  updated: readonly SubscriptionEvent[],
  ended: ReadonlySet<string>,
  since: number,
): number => {
  const latest = new Map<string, { created: number; change: "set" | "unset" }>();
  for (const event of updated) {
    if (event.created < since || event.type !== "customer.subscription.updated") continue;
    const change = cancellationChange(event);
    const id = subscriptionId(event);
    if (!change || !id) continue;
    const seen = latest.get(id);
    // Events with the same timestamp keep the first seen (Stripe lists newest first).
    if (!seen || event.created > seen.created) latest.set(id, { created: event.created, change });
  }
  let count = 0;
  for (const [id, { change }] of latest) if (change === "set" && !ended.has(id)) count++;
  return count;
};

export const summarizeSubscriptions = (input: {
  period: WidgetPeriod;
  since: number;
  subscriptions: readonly SubscriptionRow[];
  createdTruncated?: boolean;
  /** Null: the key can't read events. */
  events: {
    deleted: readonly SubscriptionEvent[];
    deletedTruncated?: boolean;
    updated: readonly SubscriptionEvent[];
    updatedTruncated?: boolean;
    incompleteBefore?: number;
  } | null;
}): SubscriptionsSummary => {
  const { period, since, subscriptions, createdTruncated = false, events } = input;
  const created = subscriptions.filter((s) => s.created >= since && isNewSubscription(s)).length;
  if (!events) return { period, since, created, createdTruncated, events: null };
  const ended = endedSubscriptionIds(events.deleted, since);
  const incomplete = events.incompleteBefore !== undefined;
  const cancelling = countCancelling(events.updated, ended, since);
  return {
    period,
    since,
    created,
    createdTruncated,
    events: {
      cancelled: ended.size,
      cancelledTruncated: (events.deletedTruncated ?? false) || incomplete,
      cancelling,
      cancellingTruncated: (events.updatedTruncated ?? false) || incomplete,
      // A deleted event that wasn't read can't take its subscription out of Cancelling. Zero can't be too high.
      cancellingMayIncludeEnded: (events.deletedTruncated ?? false) && cancelling > 0,
      ...(incomplete ? { incompleteBefore: events.incompleteBefore } : {}),
    },
  };
};

/** The instant before which Stripe may no longer return events, if the period started before it (unix seconds). */
export const eventRetentionStart = (since: number, now: Date | number): number | undefined => {
  const nowS = Math.floor((typeof now === "number" ? now : now.getTime()) / 1000);
  const oldest = nowS - EVENT_RETENTION_DAYS * DAY_SECONDS;
  return since < oldest ? oldest : undefined;
};

/**
 * Reads the period's subscriptions and subscription events (each list capped per period, side by side) and counts
 * them. A key without Events read access still gets New; any other error fails the load.
 */
export const loadSubscriptions = async (
  client: SubscriptionsClient,
  now: Date,
  period: WidgetPeriod,
  timeZone?: string,
): Promise<SubscriptionsSummary> => {
  const since = startOfPeriod(now, period, timeZone);
  const cap = { maxPages: PERIOD_MAX_PAGES[period] };
  const created = { gte: since };
  const listEvents = (type: string) =>
    listCapped<SubscriptionEvent>((page) => client.events.list({ ...page, type, created }), cap);
  const readEvents = async () => {
    try {
      return await Promise.all([
        listEvents("customer.subscription.deleted"),
        listEvents("customer.subscription.updated"),
      ]);
    } catch (error) {
      if (classifyWidgetError(error) === "permission") return null;
      throw error;
    }
  };
  const [subscriptions, events] = await Promise.all([
    listCapped<SubscriptionRow>((page) => client.subscriptions.list({ ...page, status: "all", created }), cap),
    readEvents(),
  ]);
  const incompleteBefore = eventRetentionStart(since, now);
  return summarizeSubscriptions({
    period,
    since,
    subscriptions: subscriptions.items,
    createdTruncated: subscriptions.truncated,
    events: events && {
      deleted: events[0].items,
      deletedTruncated: events[0].truncated,
      updated: events[1].items,
      updatedTruncated: events[1].truncated,
      ...(incompleteBefore !== undefined ? { incompleteBefore } : {}),
    },
  });
};

/** Minimal shape check for a cached {@link SubscriptionsSummary}. */
export const isSubscriptionsSummary = (value: unknown): value is SubscriptionsSummary => {
  if (!hasFields(value, { period: "string", since: "number", created: "number", createdTruncated: "boolean" }))
    return false;
  const summary = value as SubscriptionsSummary;
  if (!WIDGET_PERIODS.includes(summary.period)) return false;
  return (
    summary.events === null ||
    hasFields(summary.events, {
      cancelled: "number",
      cancelledTruncated: "boolean",
      cancelling: "number",
      cancellingTruncated: "boolean",
      cancellingMayIncludeEnded: "boolean",
    })
  );
};

/** A shape check that also rejects a summary for another period: switching the preference never shows stale numbers. */
export const isSubscriptionsSummaryFor =
  (period: WidgetPeriod) =>
  (value: unknown): value is SubscriptionsSummary =>
    isSubscriptionsSummary(value) && value.period === period;

// --------------------------------------------------------------------------------------------- view

const MINUS = "−";

/** "+3", "−1", "0": a signed count. */
export const formatSigned = (value: number): string =>
  value > 0 ? `+${value.toLocaleString()}` : value < 0 ? `${MINUS}${Math.abs(value).toLocaleString()}` : "0";

/**
 * The net change and how sure it is. New is a lower bound when capped, Cancelled when capped or incomplete: a capped
 * New makes the net a lower bound ("≥ +297"), a capped Cancelled an upper bound ("≤ +2"), both: unknown ("?").
 */
export const formatNet = (
  created: number,
  createdTruncated: boolean,
  cancelled: number,
  cancelledTruncated: boolean,
): { value: string; bound: "exact" | "at least" | "at most" | "unknown" } => {
  const net = created - cancelled;
  if (createdTruncated && cancelledTruncated) return { value: "?", bound: "unknown" };
  if (createdTruncated) return { value: `≥ ${formatSigned(net)}`, bound: "at least" };
  if (cancelledTruncated) return { value: `≤ ${formatSigned(net)}`, bound: "at most" };
  return { value: formatSigned(net), bound: "exact" };
};

/**
 * Cancelling and how sure it is: "12+" when updated events were capped (a lower bound), "≤ 12" when deleted events
 * were capped (some may have ended: an upper bound), "?" when both.
 */
export const formatCancelling = (
  cancelling: number,
  truncated: boolean,
  mayIncludeEnded: boolean,
): { value: string; bound: "exact" | "at least" | "at most" | "unknown" } => {
  if (truncated && mayIncludeEnded) return { value: "?", bound: "unknown" };
  if (mayIncludeEnded) return { value: `≤ ${cancelling.toLocaleString()}`, bound: "at most" };
  if (truncated) return { value: formatCount(cancelling, true), bound: "at least" };
  return { value: formatCount(cancelling, false), bound: "exact" };
};

/** "Tue, 1 Dec, 10:30": when events may be missing from. */
const formatInstant = (unixSeconds: number, locale?: string, timeZone?: string): string =>
  new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(unixSeconds * 1000);

/**
 * Subscriptions: net change (headline, titled "Net · Week"), New, Cancelled, Cancelling. A key without
 * Events read access gets New as the headline and one stat saying cancellations need that access: a net change is
 * never shown without both sides. Lower bounds end in "+"; a net change or Cancelling that isn't exact says so
 * ("≥", "≤", "?").
 * `earlierPeriod` ("Yesterday", "Last Week") marks numbers kept from an earlier period, as on the Volume card.
 */
export const subscriptionsStats = (
  summary: SubscriptionsSummary,
  earlierPeriod?: string,
  options: { locale?: string; timeZone?: string } = {},
): StatView[] => {
  const labels = PERIOD_LABELS[summary.period];
  const phrase = earlierPeriod ?? labels.phrase;
  const suffix = earlierPeriod && (earlierPeriod === labels.previous ? earlierPeriod : "Earlier");
  const named = (title: string) => (suffix ? `${title} ${suffix}` : title);
  const period = suffix || labels.title;
  const note = earlierPeriod ? `${earlierPeriod}'s numbers: ${labels.phrase}'s haven't loaded yet` : "";
  const withNote = (stat: StatView): StatView =>
    earlierPeriod ? { ...stat, detail: `${note} · ${stat.detail}`, stale: true } : stat;
  const all = { dashboardPath: "subscriptions", title: "Open Subscriptions" };
  const atLeast = (truncated: boolean) => (truncated ? " (at least)" : "");

  const { created, createdTruncated, events } = summary;
  const newDetail = `Subscriptions created ${phrase}, excluding incomplete${atLeast(createdTruncated)}: ${formatCount(created, createdTruncated)}`;

  if (!events) {
    return [
      {
        id: "new",
        title: `New · ${period}`,
        value: formatCount(created, createdTruncated),
        detail: newDetail,
        link: all,
      },
      {
        id: "cancelled",
        title: named("Cancelled"),
        value: "No Access",
        detail: "This key can't read events: allow Events read access to count cancellations and the net change",
        link: { command: "manage-profiles" },
      },
    ].map(withNote);
  }

  const {
    cancelled,
    cancelledTruncated,
    cancelling,
    cancellingTruncated,
    cancellingMayIncludeEnded,
    incompleteBefore,
  } = events;
  const retention =
    incompleteBefore !== undefined
      ? `Stripe keeps events for ${EVENT_RETENTION_DAYS} days: any before ${formatInstant(incompleteBefore, options.locale, options.timeZone ?? getLocalTimeZone())} may be missing`
      : "";
  const net = formatNet(created, createdTruncated, cancelled, cancelledTruncated);
  const cancellingBound = formatCancelling(cancelling, cancellingTruncated, cancellingMayIncludeEnded);
  const netDetail = [
    `Net change ${phrase}${net.bound === "exact" ? "" : ` (${net.bound})`}: ${formatCount(created, createdTruncated)} new, ${formatCount(cancelled, cancelledTruncated)} cancelled`,
    retention,
  ]
    .filter(Boolean)
    .join(" · ");

  const stats: StatView[] = [
    { id: "net", title: `Net · ${period}`, value: net.value, detail: netDetail, link: all },
    { id: "new", title: named("New"), value: formatCount(created, createdTruncated), detail: newDetail, link: all },
    {
      id: "cancelled",
      title: named("Cancelled"),
      value: formatCount(cancelled, cancelledTruncated),
      detail: [`Subscriptions that ended ${phrase}${atLeast(cancelledTruncated)}`, retention]
        .filter(Boolean)
        .join(" · "),
      link: { dashboardPath: "subscriptions?status=canceled", title: "Open Cancelled Subscriptions" },
    },
    {
      id: "cancelling",
      title: named("Cancelling"),
      value: cancellingBound.value,
      detail: [
        `Subscriptions set to cancel ${phrase} that haven't ended yet${cancellingBound.bound === "exact" ? "" : ` (${cancellingBound.bound})`}`,
        cancellingMayIncludeEnded
          ? "Not all cancellations were read (too many): some of these may have ended already"
          : "",
        retention,
      ]
        .filter(Boolean)
        .join(" · "),
      link: all,
    },
  ];
  return stats.map(withNote);
};

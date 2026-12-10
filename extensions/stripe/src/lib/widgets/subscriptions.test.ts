import { describe, expect, it } from "vitest";
import {
  cancellationChange,
  eventRetentionStart,
  formatCancelling,
  formatNet,
  formatSigned,
  isSubscriptionsSummary,
  isSubscriptionsSummaryFor,
  loadSubscriptions,
  subscriptionsStats,
  summarizeSubscriptions,
  type SubscriptionEvent,
  type SubscriptionRow,
  type SubscriptionsClient,
  type SubscriptionsSummary,
} from "@src/lib/widgets/subscriptions";
import { HOUR, NOW, NOW_S, listEndpoint, subscriptionEvent, subscriptionRow } from "@src/lib/widgets/fixtures";
import { PERIOD_MAX_PAGES, WIDGET_PAGE_SIZE } from "@src/lib/widgets/constants";
import { startOfPeriod } from "@src/lib/widgets/time";

const TZ = "Europe/Zurich";
const since = startOfPeriod(NOW, "today", TZ);
const MINUS = "−";

const deleted = (subId: string, created = NOW_S - HOUR, status = "canceled") =>
  subscriptionEvent("customer.subscription.deleted", { id: subId, status }, { created });
const scheduled = (subId: string, created = NOW_S - HOUR) =>
  subscriptionEvent(
    "customer.subscription.updated",
    { id: subId, cancel_at_period_end: true, cancel_at: NOW_S + 20 * 24 * HOUR },
    { created, previous: { cancel_at_period_end: false, cancel_at: null } },
  );
const resumed = (subId: string, created = NOW_S - HOUR) =>
  subscriptionEvent(
    "customer.subscription.updated",
    { id: subId, cancel_at_period_end: false, cancel_at: null },
    { created, previous: { cancel_at_period_end: true, cancel_at: NOW_S + 20 * 24 * HOUR } },
  );

/**
 * A fake client: subscriptions honour `created[gte]` and `status: "all"` (Stripe's default leaves out canceled ones),
 * events honour `type` and `created[gte]`. `eventsError` makes every events request fail.
 */
const fakeClient = (
  subscriptions: SubscriptionRow[],
  events: SubscriptionEvent[],
  options: { eventsError?: unknown } = {},
) => {
  const subs = listEndpoint(subscriptions);
  const calls: { subscriptions: Record<string, unknown>[]; events: Record<string, unknown>[] } = {
    subscriptions: [],
    events: [],
  };
  const client: SubscriptionsClient = {
    subscriptions: {
      list: async (params) => {
        calls.subscriptions.push({ ...params });
        const page = await subs.list({ ...params, status: undefined });
        return params.status === "all" ? page : { ...page, data: page.data.filter((s) => s.status !== "canceled") };
      },
    },
    events: {
      list: async (params) => {
        calls.events.push({ ...params });
        if (options.eventsError) throw options.eventsError;
        return listEndpoint(events.filter((e) => e.type === params.type)).list(params);
      },
    },
  };
  return { client, calls };
};

describe("summarizeSubscriptions", () => {
  it("counts new subscriptions, trials included, but not incomplete ones or ones created before the period", () => {
    const summary = summarizeSubscriptions({
      period: "today",
      since,
      subscriptions: [
        subscriptionRow(),
        subscriptionRow({ status: "trialing" }),
        subscriptionRow({ status: "past_due" }),
        subscriptionRow({ status: "canceled" }),
        subscriptionRow({ status: "incomplete" }),
        subscriptionRow({ status: "incomplete_expired" }),
        subscriptionRow({ created: since - 1 }),
      ],
      events: { deleted: [], updated: [] },
    });
    expect(summary.created).toBe(4);
    expect(summary.createdTruncated).toBe(false);
  });

  it("counts each ended subscription once, not those that expired incomplete or ended before the period", () => {
    const summary = summarizeSubscriptions({
      period: "today",
      since,
      subscriptions: [],
      events: {
        deleted: [
          deleted("sub_a"),
          deleted("sub_a"),
          deleted("sub_b"),
          deleted("sub_c", NOW_S - HOUR, "incomplete_expired"),
          deleted("sub_d", since - 1),
        ],
        updated: [],
      },
    });
    expect(summary.events).toEqual({
      cancelled: 2,
      cancelledTruncated: false,
      cancelling: 0,
      cancellingTruncated: false,
      cancellingMayIncludeEnded: false,
    });
  });

  it("counts subscriptions set to cancel whose latest change in the period set it and that haven't ended", () => {
    const summary = summarizeSubscriptions({
      period: "today",
      since,
      subscriptions: [],
      events: {
        deleted: [deleted("sub_ended")],
        updated: [
          scheduled("sub_set"),
          // Set, then resumed: not cancelling.
          resumed("sub_undone", NOW_S - HOUR),
          scheduled("sub_undone", NOW_S - 2 * HOUR),
          // Resumed, then set again: cancelling.
          scheduled("sub_again", NOW_S - HOUR),
          resumed("sub_again", NOW_S - 2 * HOUR),
          // Set and ended in the period: it counts as cancelled, not cancelling.
          scheduled("sub_ended", NOW_S - 2 * HOUR),
          // Set before the period.
          scheduled("sub_old", since - 1),
          // A renewal: no change to the schedule.
          subscriptionEvent(
            "customer.subscription.updated",
            { id: "sub_renewed", cancel_at_period_end: false },
            {
              previous: { status: "past_due" },
            },
          ),
        ],
      },
    });
    expect(summary.events?.cancelling).toBe(2);
    expect(summary.events?.cancelled).toBe(1);
  });

  it("marks Cancelling as possibly too high when the deleted events were capped", () => {
    const summary = summarizeSubscriptions({
      period: "today",
      since,
      subscriptions: [],
      // The subscription's deleted event may be among those not read.
      events: { deleted: [], deletedTruncated: true, updated: [scheduled("sub_maybe_ended")] },
    });
    expect(summary.events).toMatchObject({
      cancelling: 1,
      cancellingTruncated: false,
      cancellingMayIncludeEnded: true,
    });
    const cancelling = subscriptionsStats(summary).find((s) => s.id === "cancelling");
    expect(cancelling?.value).toBe("≤ 1");
    expect(cancelling?.detail).toContain("(at most)");
    expect(cancelling?.detail).toContain("some of these may have ended already");
  });

  it("never marks a zero Cancelling as possibly too high", () => {
    const summary = summarizeSubscriptions({
      period: "today",
      since,
      subscriptions: [],
      events: { deleted: [], deletedTruncated: true, updated: [] },
    });
    expect(summary.events?.cancellingMayIncludeEnded).toBe(false);
  });

  it("marks event counts as lower bounds when events before the period may be missing", () => {
    const summary = summarizeSubscriptions({
      period: "month",
      since,
      subscriptions: [],
      events: { deleted: [], updated: [], incompleteBefore: since + 60 },
    });
    expect(summary.events).toMatchObject({
      cancelledTruncated: true,
      cancellingTruncated: true,
      incompleteBefore: since + 60,
    });
  });
});

describe("cancellationChange", () => {
  const updated = (object: Record<string, unknown>, previous: Record<string, unknown>) =>
    subscriptionEvent("customer.subscription.updated", { id: "sub_x", ...object }, { previous });

  it("tells a schedule set, undone or unchanged", () => {
    expect(cancellationChange(updated({ cancel_at_period_end: true }, { cancel_at_period_end: false }))).toBe("set");
    expect(
      cancellationChange(updated({ cancel_at: NOW_S + 3600, cancel_at_period_end: false }, { cancel_at: null })),
    ).toBe("set");
    expect(
      cancellationChange(updated({ cancel_at_period_end: false, cancel_at: null }, { cancel_at_period_end: true })),
    ).toBe("unset");
    // A new cancel date: still scheduled.
    expect(cancellationChange(updated({ cancel_at: NOW_S + 7200 }, { cancel_at: NOW_S + 3600 }))).toBeUndefined();
    // The flag turned on, with `cancel_at` already set and not listed as changed: still a new schedule.
    expect(
      cancellationChange(
        updated({ cancel_at_period_end: true, cancel_at: NOW_S + 3600 }, { cancel_at_period_end: false }),
      ),
    ).toBe("set");
    // Recent API versions set both fields at once.
    expect(
      cancellationChange(
        updated(
          { cancel_at_period_end: true, cancel_at: NOW_S + 3600 },
          { cancel_at_period_end: false, cancel_at: null },
        ),
      ),
    ).toBe("set");
    expect(cancellationChange(updated({ status: "active" }, { status: "past_due" }))).toBeUndefined();
    expect(
      cancellationChange(
        subscriptionEvent("customer.subscription.updated", { id: "sub_x", cancel_at_period_end: true }),
      ),
    ).toBeUndefined();
  });
});

describe("loadSubscriptions", () => {
  it("lists all subscriptions and subscription events since the start of the period", async () => {
    const { client, calls } = fakeClient(
      [subscriptionRow(), subscriptionRow({ status: "canceled" }), subscriptionRow({ created: since - 10 })],
      [deleted("sub_gone"), deleted("sub_older", since - 10), scheduled("sub_leaving")],
    );
    const summary = await loadSubscriptions(client, NOW, "today", TZ);
    expect(summary).toEqual({
      period: "today",
      since,
      created: 2,
      createdTruncated: false,
      events: {
        cancelled: 1,
        cancelledTruncated: false,
        cancelling: 1,
        cancellingTruncated: false,
        cancellingMayIncludeEnded: false,
      },
    });
    expect(calls.subscriptions[0]).toEqual({ limit: WIDGET_PAGE_SIZE, status: "all", created: { gte: since } });
    expect(calls.events.map((c) => c.type).sort()).toEqual([
      "customer.subscription.deleted",
      "customer.subscription.updated",
    ]);
    expect(calls.events.every((c) => (c.created as { gte: number }).gte === since)).toBe(true);
  });

  it.each([
    ["today", "2026-12-10T10:30:00+01:00", "2026-12-10T00:00:00+01:00"],
    ["week", "2026-12-13T23:59:00+01:00", "2026-12-07T00:00:00+01:00"],
    ["month", "2026-12-01T00:00:00+01:00", "2026-12-01T00:00:00+01:00"],
  ] as const)("starts %s at the period's local midnight", async (period, now, start) => {
    const { client, calls } = fakeClient([], []);
    const summary = await loadSubscriptions(client, new Date(now), period, TZ);
    const expected = Math.floor(new Date(start).getTime() / 1000);
    expect(summary.since).toBe(expected);
    expect(calls.subscriptions[0].created).toEqual({ gte: expected });
  });

  it("marks capped lists with lower bounds", async () => {
    const pages = PERIOD_MAX_PAGES.today;
    const many = Array.from({ length: pages * WIDGET_PAGE_SIZE + 1 }, () => subscriptionRow());
    const gone = Array.from({ length: pages * WIDGET_PAGE_SIZE + 1 }, (_, i) => deleted(`sub_gone${i}`));
    const { client, calls } = fakeClient(many, gone);
    const summary = await loadSubscriptions(client, NOW, "today", TZ);
    expect(calls.subscriptions).toHaveLength(pages);
    expect(summary.created).toBe(pages * WIDGET_PAGE_SIZE);
    expect(summary.createdTruncated).toBe(true);
    expect(summary.events?.cancelledTruncated).toBe(true);
    expect(summary.events?.cancellingTruncated).toBe(false);
  });

  it("keeps New when the key can't read events", async () => {
    const { client } = fakeClient([subscriptionRow()], [], {
      eventsError: Object.assign(new Error("no"), { type: "StripePermissionError", statusCode: 403 }),
    });
    const summary = await loadSubscriptions(client, NOW, "today", TZ);
    expect(summary.created).toBe(1);
    expect(summary.events).toBeNull();
  });

  it("fails on any other events error", async () => {
    const { client } = fakeClient([], [], {
      eventsError: Object.assign(new Error("down"), { type: "StripeConnectionError" }),
    });
    await expect(loadSubscriptions(client, NOW, "today", TZ)).rejects.toThrow("down");
  });

  it("flags event counts when the month started more than 30 days ago", async () => {
    // 31 Dec, 12:00 in Zurich: the month started 30.5 days ago.
    const now = new Date("2026-12-31T12:00:00+01:00");
    const { client, calls } = fakeClient([], []);
    const summary = await loadSubscriptions(client, now, "month", TZ);
    // Still asks from the start of the month: Stripe may return older events.
    expect(calls.events[0].created).toEqual({ gte: summary.since });
    expect(summary.events?.incompleteBefore).toBe(Math.floor(now.getTime() / 1000) - 30 * 24 * HOUR);
    expect(summary.events?.cancelledTruncated).toBe(true);
  });
});

describe("eventRetentionStart", () => {
  it("is set only when the period started more than 30 days ago", () => {
    expect(eventRetentionStart(NOW_S - 29 * 24 * HOUR, NOW)).toBeUndefined();
    expect(eventRetentionStart(NOW_S - 30 * 24 * HOUR, NOW)).toBeUndefined();
    expect(eventRetentionStart(NOW_S - 30 * 24 * HOUR - 1, NOW)).toBe(NOW_S - 30 * 24 * HOUR);
  });
});

describe("formatSigned and formatNet", () => {
  it("signs the net change", () => {
    expect(formatSigned(3)).toBe("+3");
    expect(formatSigned(-1)).toBe(`${MINUS}1`);
    expect(formatSigned(0)).toBe("0");
    expect(formatSigned(1200)).toBe("+1,200");
  });

  it("never claims an exact net change when a side is capped", () => {
    expect(formatNet(5, false, 2, false)).toEqual({ value: "+3", bound: "exact" });
    expect(formatNet(300, true, 2, false)).toEqual({ value: "≥ +298", bound: "at least" });
    expect(formatNet(1, false, 3, true)).toEqual({ value: `≤ ${MINUS}2`, bound: "at most" });
    expect(formatNet(300, true, 300, true)).toEqual({ value: "?", bound: "unknown" });
  });
});

const summaryOf = (overrides: Partial<SubscriptionsSummary> = {}): SubscriptionsSummary => ({
  period: "week",
  since,
  created: 3,
  createdTruncated: false,
  events: {
    cancelled: 1,
    cancelledTruncated: false,
    cancelling: 2,
    cancellingTruncated: false,
    cancellingMayIncludeEnded: false,
  },
  ...overrides,
});

describe("formatCancelling", () => {
  it("is exact, a lower bound, an upper bound or unknown", () => {
    expect(formatCancelling(3, false, false)).toEqual({ value: "3", bound: "exact" });
    expect(formatCancelling(3, true, false)).toEqual({ value: "3+", bound: "at least" });
    expect(formatCancelling(3, false, true)).toEqual({ value: "≤ 3", bound: "at most" });
    expect(formatCancelling(3, true, true)).toEqual({ value: "?", bound: "unknown" });
  });
});

describe("subscriptionsStats", () => {
  it("leads with the net change, titled environment, period, account", () => {
    const stats = subscriptionsStats(summaryOf());
    expect(stats.map((s) => [s.id, s.title, s.value])).toEqual([
      ["net", "Net · Week", "+2"],
      ["new", "New", "3"],
      ["cancelled", "Cancelled", "1"],
      ["cancelling", "Cancelling", "2"],
    ]);
    expect(stats[0].detail).toBe("Net change this week: 3 new, 1 cancelled");
    expect(stats[1].detail).toBe("Subscriptions created this week, excluding incomplete: 3");
    expect(stats.every((s) => !s.stale)).toBe(true);
  });

  it("marks capped counts with + and says the net change is a bound", () => {
    const stats = subscriptionsStats(
      summaryOf({
        created: 2000,
        createdTruncated: true,
        events: {
          cancelled: 4,
          cancelledTruncated: false,
          cancelling: 0,
          cancellingTruncated: false,
          cancellingMayIncludeEnded: false,
        },
      }),
    );
    expect(stats.map((s) => s.value)).toEqual(["≥ +1,996", "2,000+", "4", "0"]);
    expect(stats[0].detail).toBe("Net change this week (at least): 2,000+ new, 4 cancelled");
  });

  it("explains event counts that may miss events older than 30 days", () => {
    const stats = subscriptionsStats(
      summaryOf({
        period: "month",
        events: {
          cancelled: 1,
          cancelledTruncated: true,
          cancelling: 0,
          cancellingTruncated: true,
          cancellingMayIncludeEnded: false,
          incompleteBefore: Date.UTC(2026, 11, 1, 11, 0) / 1000,
        },
      }),
      undefined,
      { locale: "en-GB", timeZone: "UTC" },
    );
    expect(stats.map((s) => s.value)).toEqual([`≤ +2`, "3", "1+", "0+"]);
    expect(stats[2].detail).toBe(
      "Subscriptions that ended this month (at least) · Stripe keeps events for 30 days: any before Tue 1 Dec, 11:00 may be missing",
    );
  });

  it("shows New as the headline when the key can't read events, never a net change", () => {
    const stats = subscriptionsStats(summaryOf({ events: null }));
    expect(stats.map((s) => [s.id, s.title, s.value])).toEqual([
      ["new", "New · Week", "3"],
      ["cancelled", "Cancelled", "No Access"],
    ]);
    expect(stats[1].link).toEqual({ command: "manage-profiles" });
    expect(stats[1].detail).not.toMatch(/Stripe|Error/);
  });

  it("labels and marks numbers from an earlier period", () => {
    const stats = subscriptionsStats(summaryOf(), "Last Week");
    expect(stats.map((s) => s.title)).toEqual([
      "Net · Last Week",
      "New Last Week",
      "Cancelled Last Week",
      "Cancelling Last Week",
    ]);
    expect(stats.every((s) => s.stale)).toBe(true);
    expect(stats[0].detail).toMatch(/^Last Week's numbers: this week's haven't loaded yet · Net change Last Week/);

    const older = subscriptionsStats(summaryOf(), "Week of Mon, 23 Nov");
    expect(older[0].title).toBe("Net · Earlier");
    expect(older[1].title).toBe("New Earlier");
  });
});

describe("isSubscriptionsSummary", () => {
  it("accepts summaries with and without events, and rejects other shapes and periods", () => {
    expect(isSubscriptionsSummary(summaryOf())).toBe(true);
    expect(isSubscriptionsSummary(summaryOf({ events: null }))).toBe(true);
    expect(isSubscriptionsSummary({ ...summaryOf(), events: { cancelled: "1" } })).toBe(false);
    expect(isSubscriptionsSummary({ ...summaryOf(), period: "year" })).toBe(false);
    expect(isSubscriptionsSummary({ succeeded: 1 })).toBe(false);
    expect(isSubscriptionsSummaryFor("week")(summaryOf())).toBe(true);
    expect(isSubscriptionsSummaryFor("today")(summaryOf())).toBe(false);
  });
});

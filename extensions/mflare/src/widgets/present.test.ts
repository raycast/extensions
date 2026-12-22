import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  Account,
  AccountUsage,
  UsageItem,
  WebAnalyticsBucket,
  WebAnalyticsPeriod,
  WebAnalyticsReport,
  Worker,
} from "../mflare";
import {
  chosenSiteId,
  gaugeFraction,
  markStaleItems,
  matchAccount,
  normalizePeriod,
  presentNoSites,
  presentTraffic,
  presentUsage,
  presentWorkers,
  problemFrom,
  publicText,
  staleNotice,
  WidgetReadError,
  withDeadline,
  type AccountContext,
} from "./present";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const FRESH = new Date(NOW - 5 * 60_000).toISOString();
const STALE = new Date(NOW - 31 * 60_000).toISOString();

const ACCOUNT: AccountContext = { id: "acct", name: "Personal", needsReauthorization: false };

describe("usage quotas", () => {
  it("puts a hard limit ahead of a warning, then billed overage ahead of ordinary use", () => {
    const model = presentUsage(
      usage({
        items: [
          item({ id: "normal", metric: "reads", percent: 90, level: "normal" }),
          item({ id: "billed", metric: "writes", percent: 150, level: "exceeded", billed_beyond_quota: true }),
          item({ id: "warning", metric: "lists", percent: 80, level: "warning" }),
          item({ id: "hard", metric: "requests", percent: 110, level: "exceeded" }),
        ],
      }),
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.gauges.map((gauge) => gauge.id),
      ["hard", "warning", "billed", "normal"],
    );
  });

  it("clamps a full ring at 100 percent and still shows the real percentage", () => {
    const model = presentUsage(
      usage({
        workers_plan: "free",
        items: [item({ id: "workers.requests", percent: 142.4, level: "exceeded", used: 142_400, quota: 100_000 })],
      }),
      ACCOUNT,
      NOW,
    );
    const gauge = model.gauges[0];
    assert.equal(gauge?.value, "142%");
    assert.equal(gauge?.fraction, 1);
    assert.equal(gaugeFraction(142.4), 1);
    assert.equal(gauge?.tone, "exceeded");
    assert.match(gauge?.tooltip ?? "", /Free plan hard limit/);
    assert.match(gauge?.tooltip ?? "", /Personal/);
    assert.equal(gauge?.title, "Workers");
    assert.equal(gauge?.subtitle, "Requests");
    assert.equal(gauge?.copyText, "Workers Requests: 142,400 / 100,000");
  });

  it("shows only the metric in the subtitle while keeping Service in title, including CPU Time", () => {
    const model = presentUsage(
      usage({
        items: [
          item({ id: "workers.cpu", service: "workers", metric: "cpuTime", percent: 25 }),
          item({ id: "r2.storage", service: "r2", metric: "storage", percent: 40, resets: false, unit: "bytes" }),
        ],
      }),
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.gauges.map((gauge) => ({ title: gauge.title, subtitle: gauge.subtitle })),
      [
        { title: "R2", subtitle: "Storage" },
        { title: "Workers", subtitle: "CPU Time" },
      ],
    );
    for (const gauge of model.gauges) assert.doesNotMatch(gauge.subtitle, /Personal/);
  });

  it("treats a paid included allowance as billed, not as a hard limit", () => {
    const model = presentUsage(
      usage({
        workers_plan: "paid",
        plan_source: "chosen",
        items: [
          item({
            id: "workers.requests",
            percent: 150,
            level: "exceeded",
            billed_beyond_quota: true,
            estimated_overage_cost: 1.2,
          }),
        ],
      }),
      ACCOUNT,
      NOW,
    );
    const gauge = model.gauges[0];
    assert.equal(gauge?.tone, "billed");
    assert.match(gauge?.tooltip ?? "", /Included allowance/);
    assert.match(gauge?.tooltip ?? "", /\$1\.20/);
    assert.doesNotMatch(gauge?.tooltip ?? "", /hard limit/i);
  });

  it("skips usage without a quota and keeps storage that has one", () => {
    const model = presentUsage(
      usage({
        items: [
          item({ id: "open", quota: null, percent: null }),
          item({ id: "r2.storage", metric: "storage", service: "r2", percent: 40, resets: false, unit: "bytes" }),
        ],
      }),
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.gauges.map((gauge) => gauge.id),
      ["r2.storage"],
    );
    assert.match(model.gauges[0]?.tooltip ?? "", /Current size/);
  });

  it("says when the plan is assumed or Workers Paid has ended", () => {
    const assumed = presentUsage(usage({ plan_source: "assumed", items: [item()] }), ACCOUNT, NOW);
    assert.match(assumed.gauges[0]?.tooltip ?? "", /quotas assume Free/);
    const ended = presentUsage(
      usage({ plan_source: "paid_ended", workers_plan: "free", items: [item()] }),
      ACCOUNT,
      NOW,
    );
    assert.match(ended.gauges[0]?.tooltip ?? "", /Workers Paid ended/);
  });

  it("fades a stale fetch, a service that failed to refresh, and an Account that needs signing in again", () => {
    const fresh = presentUsage(usage({ fetched_at: FRESH, items: [item()] }), ACCOUNT, NOW);
    assert.equal(fresh.gauges[0]?.stale, false);
    assert.match(fresh.gauges[0]?.tooltip ?? "", /Fetched 5 min ago/);

    const old = presentUsage(usage({ fetched_at: STALE, items: [item()] }), ACCOUNT, NOW);
    assert.equal(old.gauges[0]?.stale, true);

    const limited = presentUsage(
      usage({ fetched_at: FRESH, errors: { workers: "rate_limited" }, items: [item()] }),
      ACCOUNT,
      NOW,
    );
    assert.equal(limited.gauges[0]?.stale, true);
    assert.match(limited.gauges[0]?.tooltip ?? "", /rate limited/);

    const signedOut = presentUsage(
      usage({ fetched_at: FRESH, items: [item()] }),
      { ...ACCOUNT, needsReauthorization: true },
      NOW,
    );
    assert.equal(signedOut.gauges[0]?.stale, true);
    assert.match(signedOut.gauges[0]?.tooltip ?? "", /Sign in again in MFlare/);
  });

  it("explains an empty card and asks for Enter", () => {
    const waiting = presentUsage(usage({ fetched_at: null, items: [] }), ACCOUNT, NOW);
    assert.match(waiting.empty?.subtitle ?? "", /Press Enter/);
    assert.equal(waiting.empty?.title, "No Usage yet");

    const hidden = presentUsage(usage({ fetched_at: FRESH, items: [] }), ACCOUNT, NOW);
    assert.match(hidden.empty?.subtitle ?? "", /hidden/);

    const noQuota = presentUsage(usage({ items: [item({ quota: null, percent: null })] }), ACCOUNT, NOW);
    assert.equal(noQuota.empty?.title, "No quotas to show");
  });
});

describe("account matching", () => {
  const accounts = [account("acct-1", "Personal", true), account("acct-2", "Work", false)];

  it("matches an Account by exact ID or case-insensitive name", () => {
    assert.equal(matchAccount(accounts, "acct-2")?.id, "acct-2");
    assert.equal(matchAccount(accounts, "  personal ")?.id, "acct-1");
    assert.equal(matchAccount(accounts, "WORK")?.id, "acct-2");
  });

  it("returns nothing for an unknown or empty preference", () => {
    assert.equal(matchAccount(accounts, "missing"), undefined);
    assert.equal(matchAccount(accounts, "   "), undefined);
  });
});

describe("worker activity", () => {
  it("keeps failures and builds in progress ahead of quieter activity, then sorts by time", () => {
    const model = presentWorkers(
      [
        worker("quiet", { latest: deployment("2026-12-17T11:00:00Z") }),
        worker("old-failure", { latest: build("failed", "2026-12-16T12:00:00Z") }),
        worker("building", { latest: build("building", "2026-12-17T11:30:00Z"), has_build_in_progress: true }),
        worker("new-failure", { latest: build("failed", "2026-12-17T10:00:00Z") }),
      ],
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.rows.map((row) => row.id),
      ["building", "new-failure", "old-failure", "quiet"],
    );
    assert.equal(model.rows[0]?.tone, "running");
    assert.equal(model.rows[1]?.tone, "failed");
    assert.equal(model.rows[0]?.subtitle, "Building · main");
    assert.match(model.rows[0]?.tooltip ?? "", /Personal/);
    assert.equal(model.rows[0]?.latest?.kind, "build");
    assert.equal(model.rows[3]?.subtitle, "Deployed · wrangler");
    assert.equal(model.rows[3]?.dashboardUrl, "https://dash.cloudflare.com/acct/workers/services/view/example");
  });

  it("does not treat a cancelled build as a failure", () => {
    const model = presentWorkers(
      [
        worker("cancelled", { latest: build("cancelled", "2026-12-17T11:00:00Z") }),
        worker("failed", { latest: build("failed", "2026-12-17T08:00:00Z") }),
      ],
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.rows.map((row) => row.id),
      ["failed", "cancelled"],
    );
    assert.equal(model.rows[1]?.tone, "quiet");
    assert.equal(model.rows[1]?.subtitle, "Cancelled · main");
  });

  it("shows status alone when the activity has no branch or source", () => {
    const latest = deployment("2026-12-17T11:00:00Z");
    if (latest?.kind === "deployment") latest.source = " ";
    const model = presentWorkers([worker("quiet", { latest })], ACCOUNT, NOW);
    assert.equal(model.rows[0]?.subtitle, "Deployed");
  });

  it("marks an Account that needs signing in again and explains freshness in the tooltip", () => {
    const model = presentWorkers(
      [worker("failed", { latest: build("failed", "2026-12-17T10:00:00Z") })],
      { ...ACCOUNT, needsReauthorization: true },
      NOW,
    );
    const row = model.rows[0];
    assert.equal(row?.stale, true);
    assert.doesNotMatch(row?.subtitle ?? "", /Personal/);
    assert.match(row?.tooltip ?? "", /Sign in again in MFlare/);
    assert.match(row?.tooltip ?? "", /Last activity 2 h ago/);
    assert.match(row?.tooltip ?? "", /Personal/);
  });

  it("leaves out Workers with no activity and names the Account on an empty card", () => {
    const model = presentWorkers(
      [worker("idle", { latest: null, last_activity_at: null }), worker("done", { latest: deployment(FRESH) })],
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(
      model.rows.map((row) => row.id),
      ["done"],
    );

    const none = presentWorkers([], ACCOUNT, NOW);
    assert.equal(none.empty?.title, "No Workers");
    assert.match(none.empty?.subtitle ?? "", /Personal/);
    assert.match(none.empty?.subtitle ?? "", /Press Enter/);

    const quiet = presentWorkers([worker("idle", { latest: null, last_activity_at: null })], ACCOUNT, NOW);
    assert.equal(quiet.empty?.title, "No Deployments or Builds yet");
  });
});

describe("site traffic", () => {
  const sites = [
    site("site-1", "Example", ["example.com", "www.example.com"]),
    site("site-2", "Docs", ["docs.example.com"]),
  ];

  it("matches a preference site by ID, name, or host", () => {
    assert.equal(chosenSiteId("site-2", sites), "site-2");
    assert.equal(chosenSiteId("  EXAMPLE ", sites), "site-1");
    assert.equal(chosenSiteId("WWW.Example.com", sites), "site-1");
    assert.equal(chosenSiteId("https://docs.example.com/path", sites), "site-2");
    assert.equal(chosenSiteId("missing", sites), undefined);
  });

  it("uses the first site when the preference is empty", () => {
    assert.equal(chosenSiteId("  ", sites), "site-1");
    assert.equal(chosenSiteId(undefined, [site("", "Blank", []), site("first", "First", [])]), "first");
    assert.equal(chosenSiteId(undefined, []), undefined);
  });

  it("normalizes the period to day, week, or month", () => {
    assert.equal(normalizePeriod("week"), "week");
    assert.equal(normalizePeriod("month"), "month");
    assert.equal(normalizePeriod("day"), "day");
    assert.equal(normalizePeriod(undefined), "day");
    assert.equal(normalizePeriod("year"), "day");
  });

  it("shows visits and page views as charts with totals, colored change, and points by time", () => {
    const buckets: WebAnalyticsBucket[] = [
      { start: "2026-12-17T10:00:00Z", visits: 100, page_views: 200 },
      { start: "2026-12-17T11:00:00Z", visits: 150, page_views: 300 },
    ];
    const model = presentTraffic(
      report({ visits: 1200, pageViews: 3400, visitsChange: 12, viewsChange: -6.06, buckets }),
      ACCOUNT,
      NOW,
    );
    assert.equal(model.charts.length, 2);

    const visits = model.charts[0];
    assert.equal(visits?.id, "visits");
    assert.equal(visits?.title, "Visits · example.com");
    assert.equal(visits?.total, "1,200");
    assert.deepEqual(visits?.change, { text: "+12%", tone: "positive" });
    assert.deepEqual(visits?.points, [
      { time: Date.parse("2026-12-17T10:00:00Z"), value: 100 },
      { time: Date.parse("2026-12-17T11:00:00Z"), value: 150 },
    ]);
    assert.equal(visits?.start, Date.parse("2026-12-16T12:00:00Z"));
    assert.equal(visits?.end, Date.parse("2026-12-17T12:00:00Z"));
    assert.equal(visits?.stale, false);
    assert.match(visits?.tooltip ?? "", /Personal/);
    assert.match(visits?.tooltip ?? "", /example.com/);
    assert.match(visits?.tooltip ?? "", /Last 24 hours/);
    assert.match(visits?.tooltip ?? "", /previous 24 hours/);

    const views = model.charts[1];
    assert.equal(views?.id, "page-views");
    assert.equal(views?.title, "Page views");
    assert.equal(views?.total, "3,400");
    assert.deepEqual(views?.change, { text: "-6.06%", tone: "negative" });
    assert.deepEqual(views?.points, [
      { time: Date.parse("2026-12-17T10:00:00Z"), value: 200 },
      { time: Date.parse("2026-12-17T11:00:00Z"), value: 300 },
    ]);
  });

  it("adapts the period copy and leaves the comparison off when the previous window is missing", () => {
    const model = presentTraffic(
      report({ visits: 4, pageViews: 4, visitsChange: null, viewsChange: null }),
      ACCOUNT,
      NOW,
    );
    assert.equal(model.charts[0]?.change, null);
    assert.match(model.charts[0]?.tooltip ?? "", /No earlier 24 hours/);

    const weekly = presentTraffic(
      report({ visits: 4, pageViews: 4, visitsChange: 3, viewsChange: 0, period: "week" }),
      ACCOUNT,
      NOW,
    );
    assert.match(weekly.charts[0]?.tooltip ?? "", /Last 7 days/);
    assert.match(weekly.charts[0]?.tooltip ?? "", /previous 7 days/);
    assert.deepEqual(weekly.charts[1]?.change, { text: "0%", tone: "neutral" });

    const monthly = presentTraffic(
      report({ visits: 4, pageViews: 4, visitsChange: -2, viewsChange: -2, period: "month" }),
      ACCOUNT,
      NOW,
    );
    assert.match(monthly.charts[0]?.tooltip ?? "", /Last 30 days/);
    assert.match(monthly.charts[0]?.tooltip ?? "", /previous 30 days/);
  });

  it("handles zero or one bucket without inventing points", () => {
    const empty = presentTraffic(
      report({ visits: 0, pageViews: 0, visitsChange: null, viewsChange: null }),
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(empty.charts[0]?.points, []);
    assert.deepEqual(empty.charts[1]?.points, []);
    assert.equal(empty.charts[0]?.total, "0");

    const one = presentTraffic(
      report({
        visits: 5,
        pageViews: 7,
        visitsChange: null,
        viewsChange: null,
        buckets: [{ start: "2026-12-17T11:00:00Z", visits: 5, page_views: 7 }],
      }),
      ACCOUNT,
      NOW,
    );
    assert.deepEqual(one.charts[0]?.points, [{ time: Date.parse("2026-12-17T11:00:00Z"), value: 5 }]);
    assert.deepEqual(one.charts[1]?.points, [{ time: Date.parse("2026-12-17T11:00:00Z"), value: 7 }]);
  });

  it("marks a stale fetch and an Account that needs signing in again", () => {
    const stale = presentTraffic(
      report({ visits: 1, pageViews: 1, visitsChange: null, viewsChange: null, fetchedAt: STALE }),
      ACCOUNT,
      NOW,
    );
    assert.equal(stale.charts[0]?.stale, true);

    const signedOut = presentTraffic(
      report({ visits: 1, pageViews: 1, visitsChange: null, viewsChange: null }),
      { ...ACCOUNT, needsReauthorization: true },
      NOW,
    );
    assert.equal(signedOut.charts[0]?.stale, true);
    assert.match(signedOut.charts[0]?.tooltip ?? "", /Sign in again in MFlare/);
  });

  it("asks for Enter when the Account has no sites", () => {
    const model = presentNoSites(ACCOUNT);
    assert.equal(model.charts.length, 0);
    assert.match(model.empty?.subtitle ?? "", /Press Enter/);
    assert.match(model.empty?.subtitle ?? "", /Personal/);
  });
});

describe("widget failures", () => {
  it("uses the template's empty copy and strips a connection token", () => {
    const offline = problemFrom(Object.assign(new Error("down token=secret"), { kind: "offline" }), "Usage");
    assert.equal(offline.kind, "offline");
    assert.equal(offline.title, "Can't reach MFlare");
    assert.match(offline.subtitle, /press Enter/i);
    assert.doesNotMatch(offline.subtitle, /secret/);

    const failed = problemFrom(new Error("GET http://127.0.0.1:1/mcp?token=abc failed"), "Workers");
    assert.equal(failed.title, "Couldn't load Workers");
    assert.match(failed.subtitle, /token=…/);
    assert.doesNotMatch(failed.subtitle, /token=abc/);
    assert.match(failed.subtitle, /Press Enter/);
    assert.equal(publicText("Bearer super-secret"), "Bearer …");
  });

  it("explains a preference that matches no Account or site", () => {
    const config = problemFrom(new WidgetReadError("config", 'No Cloudflare Account matches "Work".'), "Usage");
    assert.equal(config.kind, "config");
    assert.equal(config.title, "Check the widget preferences");
    assert.match(config.subtitle, /No Cloudflare Account matches "Work"/);
    assert.match(config.subtitle, /Press Enter to configure the widget/);
  });

  it("marks cached items stale and appends why the refresh failed", () => {
    const offline = problemFrom(Object.assign(new Error("down"), { kind: "offline" }), "Usage");
    const notice = staleNotice(offline);
    assert.match(notice, /Refresh failed/);
    assert.match(notice, /Showing the last fetch/);

    const failed = problemFrom(new Error("boom"), "Usage");
    assert.match(staleNotice(failed), /boom/);

    const timedOut = problemFrom(new Error("MFlare didn't answer in time."), "Usage");
    assert.equal(staleNotice(timedOut), "Refresh failed: MFlare didn't answer in time. Showing the last fetch.");

    const items = markStaleItems(
      [
        { stale: false, tooltip: "old tooltip" },
        { stale: false, tooltip: "" },
      ],
      notice,
    );
    assert.equal(items[0]?.stale, true);
    assert.equal(items[0]?.tooltip, `old tooltip · ${notice}`);
    assert.equal(items[1]?.stale, true);
    assert.equal(items[1]?.tooltip, notice);
  });

  it("ends a read that never answers", async () => {
    await assert.rejects(withDeadline(new Promise(() => undefined), 20), (error: unknown) => {
      assert.ok(error instanceof WidgetReadError);
      assert.equal(error.kind, "failed");
      return true;
    });
  });
});

function account(id: string, name: string, isCurrent: boolean): Account {
  return {
    id,
    name,
    user: "ada@example.com",
    is_current: isCurrent,
    workers_plan: "free",
    plan_source: "chosen",
    needs_reauthorization: false,
    usage_fetched_at: null,
  };
}

function site(id: string, name: string, hosts: string[]) {
  return { id, name, hosts };
}

function usage(overrides: Partial<AccountUsage> = {}): AccountUsage {
  return {
    account_id: "acct",
    account_name: "Personal",
    workers_plan: "free",
    plan_source: "chosen",
    fetched_at: FRESH,
    items: [],
    hidden: { services: [], usages: [] },
    ...overrides,
  };
}

function item(overrides: Partial<UsageItem> = {}): UsageItem {
  return {
    id: "workers.requests",
    service: "workers",
    metric: "requests",
    used: 50,
    quota: 100,
    remaining: 50,
    unit: "count",
    percent: 50,
    level: "normal",
    billed_beyond_quota: false,
    overage_unit_price: null,
    estimated_overage_cost: null,
    period: { kind: "monthly", start: "2026-12-01T00:00:00Z", end: "2027-01-01T00:00:00Z" },
    resets: true,
    ...overrides,
  };
}

function worker(name: string, overrides: Partial<Worker> = {}): Worker {
  const latest = overrides.latest === undefined ? deployment("2026-12-17T09:00:00Z") : overrides.latest;
  return {
    name,
    last_activity_at:
      overrides.last_activity_at === undefined ? (latest?.created_on ?? null) : overrides.last_activity_at,
    latest,
    has_build_in_progress: overrides.has_build_in_progress ?? false,
    muted: overrides.muted ?? false,
    dashboard_url: overrides.dashboard_url ?? "https://dash.cloudflare.com/acct/workers/services/view/example",
  };
}

function deployment(created_on: string): Worker["latest"] {
  return { kind: "deployment", id: created_on, created_on, source: "wrangler", author_email: null, message: "ship it" };
}

function build(
  status: "failed" | "building" | "cancelled" | "queued" | "succeeded",
  created_on: string,
): Worker["latest"] {
  return {
    kind: "build",
    id: `${status}-${created_on}`,
    created_on,
    status,
    started_on: created_on,
    stopped_on: null,
    branch: "main",
    commit_hash: "abc",
    commit_message: "fix the build",
    author: "Ada",
  };
}

function report(input: {
  visits: number;
  pageViews: number;
  visitsChange: number | null;
  viewsChange: number | null;
  period?: WebAnalyticsPeriod;
  buckets?: WebAnalyticsBucket[];
  fetchedAt?: string;
}): WebAnalyticsReport {
  return {
    account_id: "acct",
    account_name: "Personal",
    site_id: "site",
    site_name: "example.com",
    host: null,
    available_hosts: ["example.com"],
    period: input.period ?? "day",
    window: { start: "2026-12-16T12:00:00Z", end: "2026-12-17T12:00:00Z" },
    fetched_at: input.fetchedAt ?? FRESH,
    summary: {
      visits: input.visits,
      page_views: input.pageViews,
      previous_visits: null,
      previous_page_views: null,
      visits_change_percent: input.visitsChange,
      page_views_change_percent: input.viewsChange,
    },
    buckets: input.buckets ?? [],
    vitals: { lcp_ms: null, inp_ms: null, cls: null },
    breakdowns: {},
    included_breakdowns: [],
    hidden_breakdowns: [],
  };
}

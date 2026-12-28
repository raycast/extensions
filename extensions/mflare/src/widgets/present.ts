import type {
  Account,
  AccountUsage,
  Activity,
  BuildStatus,
  Service,
  UsageItem,
  WebAnalyticsBucket,
  WebAnalyticsPeriod,
  WebAnalyticsReport,
  WebAnalyticsSite,
  Worker,
} from "../mflare";
import {
  amountText,
  ERROR_REASONS,
  formatNumber,
  formatPercent,
  METRIC_TITLES,
  periodText,
  SERVICE_NAMES,
  titleCase,
} from "../format";

// Raycast drops a widget run that is still loading after 30 seconds. The read has to finish before that, including
// when MFlare never answers.
export const WIDGET_DEADLINE_MS = 20_000;

// The menu bar treats Usage as out of date after 30 minutes. The cards use the same line.
export const STALE_AFTER_MS = 30 * 60 * 1000;

export type ProblemKind =
  "noConnection" | "badConnection" | "offline" | "unauthorized" | "needsPro" | "failed" | "noAccounts" | "config";

export interface WidgetProblem {
  kind: ProblemKind;
  title: string;
  subtitle: string;
}

export type WidgetResult<T> = { ok: true; model: T } | { ok: false; problem: WidgetProblem };

export interface AccountContext {
  id: string;
  name: string;
  needsReauthorization: boolean;
}

export interface Copy {
  title: string;
  subtitle: string;
}

export type GaugeTone = "exceeded" | "warning" | "billed" | "normal";

export interface GaugeModel {
  id: string;
  // Shown in the tooltip. A ring with an icon keeps this off the card, so the metric can use the visible subtitle.
  title: string;
  subtitle: string;
  value: string;
  fraction: number;
  tone: GaugeTone;
  stale: boolean;
  tooltip: string;
  service: Service;
  copyText: string;
}

export interface UsageModel {
  accountId: string;
  accountName: string;
  gauges: GaugeModel[];
  empty: Copy | null;
}

export type WorkerTone = "failed" | "running" | "ok" | "quiet";

export interface WorkerRowModel {
  id: string;
  title: string;
  subtitle: string;
  accessory?: string;
  tone: WorkerTone;
  kind: "build" | "deployment" | "none";
  tooltip: string;
  stale: boolean;
  dashboardUrl: string;
  latest: Activity | null;
}

export interface WorkerModel {
  accountId: string;
  accountName: string;
  rows: WorkerRowModel[];
  empty: Copy | null;
}

export type ChangeTone = "positive" | "negative" | "neutral";

export interface TrafficPoint {
  time: number;
  value: number;
}

export interface TrafficChange {
  text: string;
  tone: ChangeTone;
}

export interface TrafficChartModel {
  id: "visits" | "page-views";
  title: string;
  points: TrafficPoint[];
  start?: number;
  end?: number;
  total: string;
  change: TrafficChange | null;
  stale: boolean;
  tooltip: string;
}

export interface TrafficModel {
  accountId: string;
  accountName: string;
  siteId: string;
  siteName: string;
  charts: TrafficChartModel[];
  empty: Copy | null;
}

export class WidgetReadError extends Error {
  readonly kind: ProblemKind;

  constructor(kind: ProblemKind, message: string) {
    super(message);
    this.name = "WidgetReadError";
    this.kind = kind;
  }
}

const PROBLEM_KINDS = new Set<ProblemKind>([
  "noConnection",
  "badConnection",
  "offline",
  "unauthorized",
  "needsPro",
  "failed",
  "noAccounts",
  "config",
]);

const PROBLEM_COPY: Record<Exclude<ProblemKind, "failed" | "config">, Copy> = {
  noConnection: {
    title: "Connect to MFlare",
    subtitle: "Press Enter, then paste the connection from Settings › Integrations.",
  },
  badConnection: {
    title: "That isn't a connection from MFlare",
    subtitle: "Press Enter and paste the connection again.",
  },
  unauthorized: {
    title: "MFlare didn't accept the connection",
    subtitle: "Press Enter and paste a new connection.",
  },
  offline: {
    title: "Can't reach MFlare",
    subtitle: "Make sure MFlare is running, then press Enter.",
  },
  needsPro: {
    title: "Raycast needs MFlare Pro",
    subtitle: "Activate a License in MFlare, then press Enter.",
  },
  noAccounts: {
    title: "Sign in to Cloudflare in MFlare",
    subtitle: "MFlare isn't monitoring an Account yet. Press Enter after signing in.",
  },
};

export function withDeadline<T>(work: Promise<T>, ms = WIDGET_DEADLINE_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new WidgetReadError("failed", "MFlare didn't answer in time."));
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// A failed read's message is shown on the card. Never leave a connection token in that text.
export function publicText(text: string): string {
  return text.replace(/token=[^&\s]+/gi, "token=…").replace(/Bearer\s+\S+/gi, "Bearer …");
}

export function problemFrom(error: unknown, subject: string): WidgetProblem {
  const kind = readKind(error);
  if (kind === "config") {
    const message = error instanceof Error ? clip(error.message) : "";
    const detail = message ? `${message} ` : "";
    return {
      kind,
      title: "Check the widget preferences",
      subtitle: `${detail}Press Enter to configure the widget.`.trim(),
    };
  }
  if (kind !== "failed") return { kind, ...PROBLEM_COPY[kind] };
  const message = error instanceof Error ? clip(error.message) : "";
  const detail = message ? `${message} ` : "";
  return { kind, title: `Couldn't load ${subject}`, subtitle: `${detail}Press Enter to try again.`.trim() };
}

// A non-empty preference matches an Account by exact ID or case-insensitive name. Empty follows MFlare's Current
// Account instead.
export function matchAccount(accounts: Account[], preference: string): Account | undefined {
  const picked = preference.trim();
  if (!picked) return undefined;
  const lower = picked.toLowerCase();
  return (
    accounts.find((account) => account.id === picked) ??
    accounts.find((account) => account.name.trim().toLowerCase() === lower)
  );
}

// A non-empty preference matches a Web Analytics site by exact ID, or case-insensitive name or host. Empty picks the
// first site MFlare lists, the busiest from the last 7 days.
export function chosenSiteId(preference: string | undefined, sites: WebAnalyticsSite[]): string | undefined {
  const picked = preference?.trim();
  if (picked) {
    const lower = picked.toLowerCase();
    const byId =
      sites.find((site) => site.id === picked) ?? sites.find((site) => site.id.trim().toLowerCase() === lower);
    if (byId) return byId.id;
    const host = normalizeHost(picked);
    const match = sites.find((site) => {
      if (site.name?.trim().toLowerCase() === lower) return true;
      return (site.hosts ?? []).some(
        (candidate) => normalizeHost(candidate) === host || candidate.trim().toLowerCase() === lower,
      );
    });
    return match?.id;
  }
  return sites.find((site) => site.id.trim())?.id;
}

function normalizeHost(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, "")
    .replace(/\/.*$/, "");
}

export function normalizePeriod(period: string | undefined): WebAnalyticsPeriod {
  return period === "week" || period === "month" ? period : "day";
}

export function presentUsage(usage: AccountUsage, account: AccountContext, now: number): UsageModel {
  const accountName = usage.account_name || account.name || "Account";
  const gauges = quotaGauges(usage, account, accountName, now);
  return {
    accountId: usage.account_id || account.id,
    accountName,
    gauges,
    empty: gauges.length > 0 ? null : usageEmpty(usage, accountName),
  };
}

export function presentWorkers(workers: Worker[], account: AccountContext, now: number): WorkerModel {
  const accountName = account.name || "Account";
  const rows = activityRows(workers, account, accountName, now);
  return {
    accountId: account.id,
    accountName,
    rows,
    empty: rows.length > 0 ? null : workersEmpty(workers.length === 0, accountName),
  };
}

export function presentTraffic(report: WebAnalyticsReport, account: AccountContext, now: number): TrafficModel {
  const accountName = report.account_name || account.name || "Account";
  const siteName = report.site_name.trim() || report.site_id;
  const stale = account.needsReauthorization || fetchedIsStale(report.fetched_at, now);
  const period = normalizePeriod(report.period);
  const span = PERIOD_COPY[period];
  const start = parseTime(report.window.start);
  const end = parseTime(report.window.end);
  const shared = {
    accountName,
    siteName,
    start,
    end,
    fetchedAt: report.fetched_at,
    now,
    needsReauthorization: account.needsReauthorization,
    stale,
    span,
  };
  return {
    accountId: report.account_id || account.id,
    accountName,
    siteId: report.site_id,
    siteName,
    charts: [
      trafficChart({
        ...shared,
        id: "visits",
        title: `Visits · ${siteName}`,
        label: "Visits",
        count: report.summary.visits,
        change: report.summary.visits_change_percent,
        points: pointsFromBuckets(report.buckets, (bucket) => bucket.visits),
      }),
      trafficChart({
        ...shared,
        id: "page-views",
        title: "Page views",
        label: "Page views",
        count: report.summary.page_views,
        change: report.summary.page_views_change_percent,
        points: pointsFromBuckets(report.buckets, (bucket) => bucket.page_views),
      }),
    ],
    empty: null,
  };
}

export function presentNoSites(account: AccountContext): TrafficModel {
  const accountName = account.name || "Account";
  return {
    accountId: account.id,
    accountName,
    siteId: "",
    siteName: "",
    charts: [],
    empty: {
      title: "No Web Analytics sites",
      subtitle: `No site on ${accountName} had a page load in the past 7 days. Press Enter to open Web Analytics.`,
    },
  };
}

export function pointsFromBuckets(
  buckets: WebAnalyticsBucket[],
  pick: (bucket: WebAnalyticsBucket) => number,
): TrafficPoint[] {
  return buckets
    .map((bucket) => ({ time: Date.parse(bucket.start), value: pick(bucket) }))
    .filter((point) => Number.isFinite(point.time));
}

export function fetchedIsStale(fetchedAt: string | null, now: number): boolean {
  if (!fetchedAt) return true;
  const time = Date.parse(fetchedAt);
  if (Number.isNaN(time)) return true;
  return now - time > STALE_AFTER_MS;
}

export function gaugeFraction(percent: number): number {
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.min(percent, 100) / 100;
}

export interface StaleItem {
  stale: boolean;
  tooltip: string;
}

// A cached card keeps its last successful items when a refresh fails: mark each item stale and say why in its tooltip.
export function markStaleItems<T extends StaleItem>(items: T[], notice: string): T[] {
  const clean = notice.trim();
  return items.map((item) => ({
    ...item,
    stale: true,
    tooltip: clean ? (item.tooltip ? `${item.tooltip} · ${clean}` : clean) : item.tooltip,
  }));
}

export function staleNotice(problem: WidgetProblem): string {
  if (problem.kind === "offline") {
    return "Refresh failed: MFlare isn't running or Raycast is off in its Integrations. Showing the last fetch.";
  }
  if (problem.kind === "failed") {
    const detail = problem.subtitle
      .replace(/\s*Press Enter to try again\.?\s*$/i, "")
      .trim()
      .replace(/\.+$/, "");
    return `Refresh failed: ${detail || "MFlare didn't answer"}. Showing the last fetch.`;
  }
  return `Refresh failed: ${problem.title}. Showing the last fetch.`;
}

function quotaGauges(usage: AccountUsage, account: AccountContext, accountName: string, now: number): GaugeModel[] {
  const ranked = usage.items
    .map((item, index) => ({ item, index, percent: percentOf(item) }))
    .filter((entry): entry is { item: UsageItem; index: number; percent: number } => entry.percent !== null);
  ranked.sort((a, b) => {
    const risk = riskRank(toneOf(b.item, b.percent)) - riskRank(toneOf(a.item, a.percent));
    if (risk !== 0) return risk;
    if (a.percent !== b.percent) return b.percent - a.percent;
    return a.index - b.index;
  });

  const seen = new Set<string>();
  const gauges: GaugeModel[] = [];
  for (const entry of ranked) {
    if (seen.has(entry.item.id)) continue;
    seen.add(entry.item.id);
    gauges.push(gaugeModel(entry.item, entry.percent, usage, account, accountName, now));
    if (gauges.length === 12) break;
  }
  return gauges;
}

function gaugeModel(
  item: UsageItem,
  percent: number,
  usage: AccountUsage,
  account: AccountContext,
  accountName: string,
  now: number,
): GaugeModel {
  const tone = toneOf(item, percent);
  const serviceName = SERVICE_NAMES[item.service] ?? item.service;
  const metric = METRIC_TITLES[item.metric] ?? titleCase(item.metric);
  const serviceError = usage.errors?.[item.service];
  const stale = account.needsReauthorization || Boolean(serviceError) || fetchedIsStale(usage.fetched_at, now);
  const tooltip = [
    accountName,
    amountText(item),
    periodText(item),
    limitNote(item, percent, usage.workers_plan),
    planNote(usage.plan_source),
    serviceError
      ? `Couldn't refresh (${ERROR_REASONS[serviceError] ?? serviceError}). Showing the last fetch.`
      : undefined,
    freshnessText(usage.fetched_at, now, account.needsReauthorization),
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");

  return {
    id: item.id,
    title: serviceName,
    subtitle: metric,
    value: formatPercent(percent),
    fraction: gaugeFraction(percent),
    tone,
    stale,
    tooltip,
    service: item.service,
    copyText: `${serviceName} ${metric}: ${amountText(item)}`,
  };
}

// Usage past an included allowance is billed, so it isn't a hard-cap failure. A Free quota that is full is.
function toneOf(item: UsageItem, percent: number): GaugeTone {
  if (item.billed_beyond_quota && percent >= 100) return "billed";
  if (item.level === "exceeded" && !item.billed_beyond_quota) return "exceeded";
  if (item.level === "warning" && !item.billed_beyond_quota) return "warning";
  return "normal";
}

function riskRank(tone: GaugeTone): number {
  if (tone === "exceeded") return 2;
  if (tone === "warning") return 1;
  return 0;
}

function percentOf(item: UsageItem): number | null {
  if (item.quota === null || item.quota <= 0) return null;
  if (item.percent !== null && Number.isFinite(item.percent)) return item.percent;
  if (!Number.isFinite(item.used)) return null;
  return (item.used / item.quota) * 100;
}

function usageEmpty(usage: AccountUsage, accountName: string): Copy {
  if (!usage.fetched_at && usage.items.length === 0) {
    return {
      title: "No Usage yet",
      subtitle: `MFlare hasn't fetched ${accountName}'s Usage yet. Press Enter to open Usage.`,
    };
  }
  if (usage.items.length === 0) {
    return {
      title: "No Usage to show",
      subtitle: `Every Service on ${accountName} is hidden in MFlare. Press Enter to open Usage.`,
    };
  }
  return {
    title: "No quotas to show",
    subtitle: `None of ${accountName}'s visible Usage has a quota. Press Enter to open Usage.`,
  };
}

function activityRows(workers: Worker[], account: AccountContext, accountName: string, now: number): WorkerRowModel[] {
  return workers
    .map((worker, index) => ({ worker, index }))
    .filter(({ worker }) => worker.latest !== null || worker.last_activity_at !== null)
    .sort((a, b) => {
      const priority = activityPriority(a.worker) - activityPriority(b.worker);
      if (priority !== 0) return priority;
      const time = activityTime(b.worker) - activityTime(a.worker);
      if (time !== 0) return time;
      return a.index - b.index;
    })
    .slice(0, 12)
    .map(({ worker }) => workerRow(worker, account, accountName, now));
}

// Failures and builds in progress stay ahead of everything else. Inside that group, the newer activity comes first.
function activityPriority(worker: Worker): number {
  return isFailed(worker) || isRunning(worker) ? 0 : 1;
}

function isRunning(worker: Worker): boolean {
  return worker.has_build_in_progress || (worker.latest?.kind === "build" && isBuildRunning(worker.latest.status));
}

function isFailed(worker: Worker): boolean {
  return worker.latest?.kind === "build" && worker.latest.status === "failed";
}

function isBuildRunning(status: BuildStatus): boolean {
  return status === "queued" || status === "building";
}

function activityTime(worker: Worker): number {
  const time = Date.parse(worker.last_activity_at ?? worker.latest?.created_on ?? "");
  return Number.isNaN(time) ? 0 : time;
}

function workerRow(worker: Worker, account: AccountContext, accountName: string, now: number): WorkerRowModel {
  const label = activityLabel(worker);
  const tone = activityTone(label);
  const summary = activitySummary(worker);
  const detail = activityDetail(worker);
  const lastActivityAt = worker.last_activity_at ?? worker.latest?.created_on ?? null;
  const tooltip = [
    accountName,
    label,
    worker.muted ? "Muted in MFlare" : undefined,
    detail,
    activityFreshness(lastActivityAt, now),
    account.needsReauthorization ? "Sign in again in MFlare to update." : undefined,
  ]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
  return {
    id: worker.name,
    title: worker.name,
    subtitle: summary ? `${label} · ${summary}` : label,
    accessory: relativeTime(lastActivityAt, now),
    tone,
    kind: worker.latest?.kind ?? "none",
    tooltip,
    stale: account.needsReauthorization,
    dashboardUrl: worker.dashboard_url,
    latest: worker.latest,
  };
}

function activityLabel(worker: Worker): string {
  const latest = worker.latest;
  if (isRunning(worker)) {
    return latest?.kind === "build" && latest.status === "queued" ? "Queued" : "Building";
  }
  if (latest?.kind === "build") {
    if (latest.status === "failed") return "Failed";
    if (latest.status === "cancelled") return "Cancelled";
    return "Built";
  }
  if (latest?.kind === "deployment") return "Deployed";
  return "Activity";
}

function activityTone(label: string): WorkerTone {
  if (label === "Failed") return "failed";
  if (label === "Building" || label === "Queued") return "running";
  if (label === "Built" || label === "Deployed") return "ok";
  return "quiet";
}

function activitySummary(worker: Worker): string | undefined {
  const latest = worker.latest;
  if (!latest) return undefined;
  const text = latest.kind === "deployment" ? latest.source : latest.branch;
  return text?.trim() || undefined;
}

function activityDetail(worker: Worker): string | undefined {
  const latest = worker.latest;
  if (!latest) return undefined;
  if (latest.kind === "deployment") return [latest.source, firstLine(latest.message)].filter(Boolean).join(" · ");
  return [latest.branch, firstLine(latest.commit_message)].filter((part): part is string => Boolean(part)).join(" · ");
}

function workersEmpty(noWorkers: boolean, accountName: string): Copy {
  if (noWorkers) {
    return {
      title: "No Workers",
      subtitle: `${accountName} has no Workers yet. Press Enter to open Workers.`,
    };
  }
  return {
    title: "No Deployments or Builds yet",
    subtitle: `${accountName}'s Workers have no deployment or build yet. Press Enter to open Workers.`,
  };
}

type SpanCopy = {
  label: string;
  span: string;
};

const PERIOD_COPY: Record<WebAnalyticsPeriod, SpanCopy> = {
  day: { label: "Last 24 hours", span: "24 hours" },
  week: { label: "Last 7 days", span: "7 days" },
  month: { label: "Last 30 days", span: "30 days" },
};

function trafficChart(input: {
  id: TrafficChartModel["id"];
  title: string;
  label: string;
  count: number;
  change: number | null;
  points: TrafficPoint[];
  start?: number;
  end?: number;
  accountName: string;
  siteName: string;
  fetchedAt: string;
  now: number;
  needsReauthorization: boolean;
  stale: boolean;
  span: SpanCopy;
}): TrafficChartModel {
  return {
    id: input.id,
    title: input.title,
    points: input.points,
    start: input.start,
    end: input.end,
    total: formatCount(input.count),
    change: changeModel(input.change),
    stale: input.stale,
    tooltip: [
      input.accountName,
      `${input.label} for ${input.siteName}`,
      input.span.label,
      comparison(input.change, input.span.span),
      freshnessText(input.fetchedAt, input.now, input.needsReauthorization),
    ].join(" · "),
  };
}

function changeModel(change: number | null): TrafficChange | null {
  if (change === null || !Number.isFinite(change)) return null;
  return {
    text: formatChange(change),
    tone: change > 0 ? "positive" : change < 0 ? "negative" : "neutral",
  };
}

function comparison(change: number | null, span: string): string {
  if (change === null || !Number.isFinite(change)) return `No earlier ${span} to compare.`;
  return `${formatChange(change)} vs the previous ${span}.`;
}

function parseTime(iso: string | null | undefined): number | undefined {
  if (!iso) return undefined;
  const time = Date.parse(iso);
  return Number.isNaN(time) ? undefined : time;
}

function limitNote(item: UsageItem, percent: number, plan: AccountUsage["workers_plan"]): string | undefined {
  if (item.billed_beyond_quota && percent >= 100) {
    if (item.estimated_overage_cost === null) return "Included allowance. Usage past it is billed.";
    return `Included allowance. Usage past it is billed. Estimated overage ${formatMoney(item.estimated_overage_cost)}.`;
  }
  if (percent >= 100 || (item.level === "exceeded" && !item.billed_beyond_quota)) {
    return plan === "free"
      ? "Free plan hard limit. Usage past it is blocked."
      : "Hard limit. Usage past it is blocked.";
  }
  if (item.level === "warning" && !item.billed_beyond_quota) return "Near the limit.";
  return undefined;
}

function planNote(source: AccountUsage["plan_source"]): string | undefined {
  if (source === "assumed") return "No plan chosen, so quotas assume Free.";
  if (source === "paid_ended") return "Workers Paid ended, so these are Free quotas.";
  return undefined;
}

function freshnessText(fetchedAt: string | null, now: number, needsReauthorization: boolean): string {
  if (needsReauthorization) return "Sign in again in MFlare to update.";
  if (!fetchedAt) return "Not fetched yet.";
  const minutes = Math.round((now - Date.parse(fetchedAt)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return "Fetched just now.";
  if (minutes < 60) return `Fetched ${minutes} min ago.`;
  return `Fetched ${Math.round(minutes / 60)} h ago.`;
}

function activityFreshness(iso: string | null, now: number): string {
  if (!iso) return "No activity recorded.";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "No activity time.";
  const minutes = Math.round((now - time) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return "Last activity just now.";
  if (minutes < 60) return `Last activity ${minutes} min ago.`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Last activity ${hours} h ago.`;
  return `Last activity ${Math.round(hours / 24)} d ago.`;
}

function relativeTime(iso: string | null, now: number): string | undefined {
  if (!iso) return undefined;
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return undefined;
  const minutes = Math.round((now - time) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

function formatChange(percent: number): string {
  const rounded = Math.round(percent * 100) / 100;
  const text = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2);
  return `${percent > 0 ? "+" : ""}${text}%`;
}

function formatCount(value: number): string {
  return formatNumber(value, 0);
}

function formatMoney(amount: number): string {
  return amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function firstLine(text: string | null): string | undefined {
  const line = text?.split("\n")[0]?.trim();
  return line || undefined;
}

function readKind(error: unknown): ProblemKind {
  if (error instanceof WidgetReadError) return error.kind;
  if (typeof error === "object" && error !== null && "kind" in error) {
    const kind = (error as { kind: unknown }).kind;
    if (typeof kind === "string" && PROBLEM_KINDS.has(kind as ProblemKind)) return kind as ProblemKind;
  }
  return "failed";
}

function clip(text: string): string {
  const clean = publicText(text).replace(/\s+/g, " ").trim();
  if (clean.length <= 180) return clean;
  return `${clean.slice(0, 179)}…`;
}

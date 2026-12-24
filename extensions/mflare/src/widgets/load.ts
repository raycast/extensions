import { Cache } from "@raycast/api";
import {
  getUsage,
  getWebAnalytics,
  listAccounts,
  listWebAnalyticsSites,
  listWorkers,
  type Account,
  type WebAnalyticsPeriod,
} from "../mflare";
import {
  chosenSiteId,
  markStaleItems,
  matchAccount,
  normalizePeriod,
  presentNoSites,
  presentTraffic,
  presentUsage,
  presentWorkers,
  problemFrom,
  staleNotice,
  WidgetReadError,
  withDeadline,
  type AccountContext,
  type TrafficModel,
  type UsageModel,
  type WidgetResult,
  type WorkerModel,
} from "./present";

// The last successful presentation model for each widget and preference set, so a transient failure keeps the card's
// last data marked stale. Only presentation models are cached, never connections or tokens.
const cache = new Cache({ namespace: "mflare-widgets-v1" });

// Widgets follow the Account MFlare is showing, unless the widget's Account preference names or IDs one.
export function loadUsageQuotas(accountPreference?: string): Promise<WidgetResult<UsageModel>> {
  const key = preferenceKey("usage-quotas", [accountPreference]);
  return settle(
    "Usage",
    key,
    (model, notice) => ({ ...model, gauges: markStaleItems(model.gauges, notice) }),
    () => readUsage(accountPreference),
  );
}

export function loadWorkerActivity(accountPreference?: string): Promise<WidgetResult<WorkerModel>> {
  const key = preferenceKey("worker-activity", [accountPreference]);
  return settle(
    "Workers",
    key,
    (model, notice) => ({ ...model, rows: markStaleItems(model.rows, notice) }),
    () => readWorkers(accountPreference),
  );
}

export function loadSiteTraffic(
  sitePreference?: string,
  period?: WebAnalyticsPeriod | string,
  accountPreference?: string,
): Promise<WidgetResult<TrafficModel>> {
  const resolvedPeriod = normalizePeriod(period);
  const key = preferenceKey("site-traffic", [accountPreference, sitePreference, resolvedPeriod]);
  return settle(
    "Web Analytics",
    key,
    (model, notice) => ({ ...model, charts: markStaleItems(model.charts, notice) }),
    () => readTraffic(sitePreference ?? "", resolvedPeriod, accountPreference),
  );
}

async function readUsage(accountPreference?: string): Promise<UsageModel> {
  const account = await currentAccount(accountPreference);
  const usage = await getUsage(account.id);
  return presentUsage(usage, contextOf(account), Date.now());
}

// The list is what MFlare already knows. Build Logs stay in the Workers command, which is the only place that asks
// Cloudflare for them.
async function readWorkers(accountPreference?: string): Promise<WorkerModel> {
  const account = await currentAccount(accountPreference);
  const workers = await listWorkers(account.id);
  return presentWorkers(workers, contextOf(account), Date.now());
}

async function readTraffic(
  sitePreference: string,
  period: WebAnalyticsPeriod,
  accountPreference?: string,
): Promise<TrafficModel> {
  const account = await currentAccount(accountPreference);
  const context = contextOf(account);
  const picked = sitePreference.trim();
  const listed = await listWebAnalyticsSites(account.id);
  const siteId = chosenSiteId(picked || undefined, listed.sites);
  if (!siteId) {
    if (picked) {
      throw new WidgetReadError(
        "config",
        `No Web Analytics site matches "${picked}". Enter a site name, host, or Site ID, or leave it empty for the busiest site.`,
      );
    }
    return presentNoSites(context);
  }
  // An empty breakdown list asks for none of them, so the card doesn't query pages, referrers, or the other tables.
  const report = await getWebAnalytics({ accountId: account.id, siteId, period, breakdowns: [] });
  return presentTraffic(report, context, Date.now());
}

async function currentAccount(preference?: string): Promise<Account> {
  const accounts = await listAccounts();
  const picked = preference?.trim();
  if (picked) {
    const account = matchAccount(accounts, picked);
    if (!account) {
      throw new WidgetReadError(
        "config",
        `No Cloudflare Account matches "${picked}". Enter an Account name or ID, or leave it empty to follow MFlare's Current Account.`,
      );
    }
    return account;
  }
  const account = accounts.find((item) => item.is_current) ?? accounts[0];
  if (!account) throw new WidgetReadError("noAccounts", "MFlare isn't monitoring any Cloudflare Account yet.");
  return account;
}

function contextOf(account: Account): AccountContext {
  return { id: account.id, name: account.name, needsReauthorization: account.needs_reauthorization };
}

function preferenceKey(widget: string, parts: (string | undefined)[]): string {
  return [widget, ...parts.map((part) => encodeURIComponent((part ?? "").trim().toLowerCase()))].join("|");
}

async function settle<T extends { empty: unknown }>(
  subject: string,
  key: string,
  stale: (model: T, notice: string) => T,
  read: () => Promise<T>,
): Promise<WidgetResult<T>> {
  try {
    const model = await withDeadline(read());
    storeCache(key, model);
    return { ok: true, model };
  } catch (error) {
    const problem = problemFrom(error, subject);
    if (problem.kind === "offline" || problem.kind === "failed") {
      try {
        const cached = readCache<T>(key);
        if (cached && cached.empty === null) return { ok: true, model: stale(cached, staleNotice(problem)) };
      } catch {
        removeCache(key);
      }
    } else {
      removeCache(key);
    }
    return { ok: false, problem };
  }
}

function storeCache<T>(key: string, model: T): void {
  try {
    cache.set(key, JSON.stringify(model));
  } catch {
    // The cache is best-effort: a read still works without it.
  }
}

function readCache<T>(key: string): T | undefined {
  const raw = cache.get(key);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    removeCache(key);
    return undefined;
  }
}

function removeCache(key: string): void {
  try {
    cache.remove(key);
  } catch {
    // Nothing to clear when the cache isn't available.
  }
}

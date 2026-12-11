import { formatClock, formatDuration } from "./format.ts";
import type { CachedUsagePayload } from "./usage-cache.ts";
import type { LimitAgentId, UsageLimit } from "./usage-limits.ts";

/** A gauges card shows at most twelve items. */
export const MAX_GAUGES = 12;

/** One provider account's limits, read from the cache. */
export interface LimitSource {
  agentId: LimitAgentId;
  /** The Agent Usage list row to open, such as `codex` or `codex-account-1`. */
  rowId: string;
  title: string;
  limits: UsageLimit[];
  fetchedAt: number;
  isStale: boolean;
  refreshFailed: boolean;
}

export interface GaugeLimit extends UsageLimit {
  source: LimitSource;
}

export interface CachedReading<TUsage> {
  usage: TUsage;
  fetchedAt: number;
  refreshFailed: boolean;
}

/** The latest cached usage, or the last success when the latest refresh failed. */
export function pickReading<TUsage>(
  latest: CachedUsagePayload<TUsage, unknown> | undefined,
  lastSuccess: CachedUsagePayload<TUsage, unknown> | undefined,
): CachedReading<TUsage> | null {
  if (latest && latest.usage !== null && latest.error === null) {
    return { usage: latest.usage, fetchedAt: latest.timestamp, refreshFailed: false };
  }
  if (lastSuccess && lastSuccess.usage !== null && sameCredentials(latest, lastSuccess)) {
    return { usage: lastSuccess.usage, fetchedAt: lastSuccess.timestamp, refreshFailed: latest !== undefined };
  }
  return null;
}

/** Reuse a last success only when it came from the same credentials as the latest payload. */
function sameCredentials(
  latest: CachedUsagePayload<unknown, unknown> | undefined,
  lastSuccess: CachedUsagePayload<unknown, unknown>,
): boolean {
  return latest === undefined || latest.authHash === lastSuccess.authHash;
}

interface CachedAccountRow<TUsage> {
  accountId: string;
  label: string;
  usage: TUsage | null;
  error: unknown;
}

export interface CachedAccountReading<TUsage> extends CachedReading<TUsage> {
  accountId: string;
  label: string;
}

/** Each account's latest usage, or its last success when its latest refresh failed. */
export function pickAccountReadings<TUsage>(
  latest: CachedUsagePayload<CachedAccountRow<TUsage>[], unknown> | undefined,
  lastSuccess: CachedUsagePayload<CachedAccountRow<TUsage>[], unknown> | undefined,
): CachedAccountReading<TUsage>[] {
  const rows = latest?.usage ?? lastSuccess?.usage ?? [];
  const fetchedAt = latest?.usage ? latest.timestamp : (lastSuccess?.timestamp ?? 0);
  return rows.flatMap((row): CachedAccountReading<TUsage>[] => {
    if (row.usage !== null && row.error === null) {
      return [{ accountId: row.accountId, label: row.label, usage: row.usage, fetchedAt, refreshFailed: false }];
    }
    const success = lastSuccess?.usage?.find((candidate) => candidate.accountId === row.accountId);
    if (!success || success.usage === null || !lastSuccess || !sameCredentials(latest, lastSuccess)) return [];
    return [
      {
        accountId: row.accountId,
        label: row.label,
        usage: success.usage,
        fetchedAt: lastSuccess.timestamp,
        refreshFailed: true,
      },
    ];
  });
}

/** A reading is stale once it misses three background refreshes, and never sooner than ten minutes. */
export function isReadingStale(fetchedAt: number, now: number, refreshIntervalMs: number): boolean {
  return now - fetchedAt > Math.max(3 * refreshIntervalMs, 10 * 60_000);
}

/**
 * Each account's binding window comes before any account's secondary ones, so the
 * first page of a narrow card shows every provider. Ties keep the provider order.
 */
export function selectGaugeLimits(sources: LimitSource[]): GaugeLimit[] {
  return sources
    .flatMap((source) => source.limits.map((limit) => ({ ...limit, source })))
    .map((limit, index) => ({ limit, index }))
    .sort((a, b) => a.limit.priority - b.limit.priority || a.index - b.index)
    .slice(0, MAX_GAUGES)
    .map(({ limit }) => limit);
}

export type WarningLevel = "critical" | "warning";

export function getWarningLevel(percentageRemaining: number): WarningLevel | null {
  if (percentageRemaining <= 10) return "critical";
  if (percentageRemaining <= 30) return "warning";
  return null;
}

export function formatResetsIn(resetsAt: number | null, now: number): string | null {
  if (resetsAt === null) return null;
  const seconds = Math.round((resetsAt - now) / 1000);
  return seconds <= 0 ? "Resets now" : `Resets in ${formatDuration(seconds)}`;
}

export function formatStaleTooltip(source: LimitSource): string | undefined {
  if (!source.isStale && !source.refreshFailed) return undefined;
  const updated = `Updated ${formatClock(source.fetchedAt)}`;
  return source.refreshFailed ? `${updated}. The last refresh failed.` : updated;
}

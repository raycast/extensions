import type { ClearedApp, ClearReport } from "./engine.ts";
import { identifierKey } from "./identifiers.ts";

/** Run count and known database notification counts in one reporting period. */
export interface Totals {
  runs: number;
  counts: ClearedApp[];
}
/** A local calendar day, independent of daylight-saving changes or the current UTC date. */
export interface Daily extends Totals {
  day: string;
}
/**
 * The last nonempty result, retained across empty runs. Only identifiers and aggregate
 * counts can be replayed.
 */
export interface LastClear {
  at: number;
  apps: ClearedApp[];
  kept: number;
  incomplete: boolean;
}
/**
 * Numeric stage timings and service results. No paths, process output or raw
 * notifications are persisted.
 */
export interface Trace {
  preflightMs: number;
  databaseMs: number;
  archivesMs: number;
  refresh: "skipped" | "full" | "interface";
  services: { ms: number; ok: boolean }[];
}

/**
 * Backward-compatible local statistics. Old records may have only lifetime totals and
 * the most recent duration.
 */
export interface Statistics extends Totals {
  lastEngineMs: number;
  lastCommandMs: number;
  // Absent on installations that predate history. Never invent dates for old counts.
  days?: Daily[];
  last?: LastClear;
  trace?: Trace;
}

/** Number of local day buckets retained on the next recorded run. */
export const HISTORY_DAYS = 30;
/**
 * Available reporting windows. Lifetime totals can include data that predates the daily
 * history.
 */
export type Period = "all" | "today" | "week" | "month";

/** Narrow an untrusted persisted value to a record before reading its fields. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
/** Reject fractional, negative and unsafe integers at the storage boundary. */
function unsigned(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}
/** Validate per-app identifiers and counts before building charts or replaying a result. */
function isCounts(value: unknown): value is ClearedApp[] {
  return (
    Array.isArray(value) &&
    value.every(
      (row: unknown) =>
        isObject(row) &&
        typeof row.identifier === "string" &&
        unsigned(row.notifications),
    )
  );
}
/** Reject normalized dates such as February 30 and malformed count arrays. */
function isDay(value: unknown): value is Daily {
  if (
    !isObject(value) ||
    typeof value.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.day)
  )
    return false;
  const stamp = new Date(value.day + "T00:00:00Z");
  return (
    Number.isFinite(+stamp) &&
    stamp.toISOString().slice(0, 10) === value.day &&
    unsigned(value.runs) &&
    isCounts(value.counts)
  );
}
/** Require a timing for every attempted service in the recorded refresh mode. */
function isTrace(value: unknown): value is Trace {
  if (
    !isObject(value) ||
    !unsigned(value.preflightMs) ||
    !unsigned(value.databaseMs) ||
    !unsigned(value.archivesMs)
  )
    return false;
  const expected =
    value.refresh === "full"
      ? 3
      : value.refresh === "interface"
        ? 1
        : value.refresh === "skipped"
          ? 0
          : -1;
  return (
    Array.isArray(value.services) &&
    value.services.length === expected &&
    value.services.every(
      (service: unknown) =>
        isObject(service) &&
        unsigned(service.ms) &&
        typeof service.ok === "boolean",
    )
  );
}
/** An empty or undatable run is not a valid replay receipt. */
function isLast(value: unknown): value is LastClear {
  return (
    isObject(value) &&
    unsigned(value.at) &&
    value.at > 0 &&
    value.at <= 8640000000000000 &&
    isCounts(value.apps) &&
    value.apps.length > 0 &&
    unsigned(value.kept) &&
    typeof value.incomplete === "boolean"
  );
}

/**
 * Validate stored JSON before adding to it. Invalid history is recoverable only through
 * the explicit reset action.
 */
export function readStatistics(raw?: string): Statistics {
  if (raw === undefined)
    return { runs: 0, counts: [], lastEngineMs: 0, lastCommandMs: 0 };
  const value: unknown = JSON.parse(raw);
  /**
   * Stop a read-modify-write cycle rather than replacing an unreadable history with
   * zeroes.
   */
  function invalid(): never {
    throw new Error("Invalid statistics. Reset to start again.");
  }
  if (
    !isObject(value) ||
    !unsigned(value.runs) ||
    !isCounts(value.counts) ||
    !unsigned(value.lastEngineMs) ||
    !unsigned(value.lastCommandMs)
  )
    return invalid();
  const result: Statistics = {
    runs: value.runs,
    counts: value.counts,
    lastEngineMs: value.lastEngineMs,
    lastCommandMs: value.lastCommandMs,
  };
  if ("trace" in value) {
    if (!isTrace(value.trace)) return invalid();
    result.trace = value.trace;
  }
  if ("last" in value) {
    if (!isLast(value.last)) return invalid();
    result.last = value.last;
  }
  if ("days" in value) {
    if (
      !Array.isArray(value.days) ||
      value.days.length > HISTORY_DAYS ||
      !value.days.every(isDay) ||
      new Set(value.days.map((item) => item.day)).size !== value.days.length
    )
      return invalid();
    result.days = value.days;
  }
  return result;
}

/** Combine casing variants and omit uncounted archives from numeric rankings. */
function mergeCounts(apps: ClearedApp[]): ClearedApp[] {
  const totals = new Map<string, ClearedApp>();
  for (const { identifier, notifications } of apps) {
    if (!notifications) continue; // Archive counts are unknown.
    const key = identifierKey(identifier);
    totals.set(key, {
      identifier,
      notifications: notifications + (totals.get(key)?.notifications ?? 0),
    });
  }
  return [...totals.values()].sort(
    (a, b) =>
      b.notifications - a.notifications ||
      a.identifier.localeCompare(b.identifier),
  );
}

/** Local calendar arithmetic deliberately handles 23- and 25-hour days. */
export function dayKey(at: Date, offset = 0): string {
  const date = new Date(
    at.getFullYear(),
    at.getMonth(),
    at.getDate() + offset,
    12,
  );
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/**
 * Update lifetime and daily totals without changing previous data. Trim old buckets on
 * each write.
 */
export function accumulate(
  previous: Statistics,
  apps: ClearedApp[],
  engineMs: number,
  commandMs: number,
  at = new Date(),
): Statistics {
  const today = dayKey(at),
    first = dayKey(at, 1 - HISTORY_DAYS);
  const days = (previous.days ?? []).filter(
    (d) => d.day >= first && d.day <= today,
  );
  const existing = days.find((d) => d.day === today);
  const bucket: Daily = {
    day: today,
    runs: (existing?.runs ?? 0) + 1,
    counts: mergeCounts([...(existing?.counts ?? []), ...apps]),
  };
  return {
    runs: previous.runs + 1,
    counts: mergeCounts([...previous.counts, ...apps]),
    lastEngineMs: engineMs,
    lastCommandMs: Math.round(commandMs),
    days: [...days.filter((d) => d.day !== today), bucket],
  };
}

/** Persist numeric timings, never paths, command output or notification contents. */
export function recordRun(
  previous: Statistics,
  apps: ClearedApp[],
  report: ClearReport,
  commandMs: number,
  incomplete: boolean,
  at = new Date(),
): Statistics {
  const next = accumulate(previous, apps, report.durationMs, commandMs, at);
  const { services } = report;
  next.trace = {
    ...report.timings,
    refresh: services.status === "ran" ? services.mode : "skipped",
    services:
      services.status === "ran"
        ? services.steps.map((s) => ({ ms: s.durationMs, ok: s.ok }))
        : [],
  };
  if (apps.length) {
    next.last = {
      at: +at,
      apps,
      kept:
        report.scope === "keep" && report.database.status === "ok"
          ? report.database.remaining
          : 0,
      incomplete,
    };
  } else if (previous.last) next.last = previous.last;
  return next;
}

/**
 * Supply an ordered series ending today, filling unrecorded days with zero recorded
 * clears.
 */
export function windowDays(
  stats: Statistics,
  length: 7 | 30,
  at = new Date(),
): Daily[] {
  const byDate = new Map(stats.days?.map((d) => [d.day, d]));
  return Array.from({ length }, (_, i) => {
    const day = dayKey(at, i + 1 - length);
    return byDate.get(day) ?? { day, runs: 0, counts: [] };
  });
}

/**
 * Aggregate just the selected window, preserving older undated counts for the lifetime
 * view only.
 */
export function periodTotals(
  stats: Statistics,
  period: Period,
  at = new Date(),
): Totals {
  if (period === "all") return { runs: stats.runs, counts: stats.counts };
  if (period === "today")
    return (
      stats.days?.find((d) => d.day === dayKey(at)) ?? { runs: 0, counts: [] }
    );
  const days = windowDays(stats, period === "week" ? 7 : 30, at);
  return {
    runs: days.reduce((sum, d) => sum + d.runs, 0),
    counts: mergeCounts(days.flatMap((d) => d.counts)),
  };
}

/** Sum known deliveries. An archive-only source contributes no invented count. */
export function totalCount(rows: ClearedApp[]): number {
  return rows.reduce((sum, row) => sum + row.notifications, 0);
}

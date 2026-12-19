import { Cache } from "@raycast/api";
import { z } from "zod";
import { getUsageCommandConfiguration, preferences } from "../preferences";
import {
  SummaryUsageReport,
  SummaryUsageReportSchema,
  SessionUsageReport,
  SessionUsageReportSchema,
} from "../types/usage-types";
import { getLocalUsage as usage } from "./local-report";
import { calculateModelUsage, getRecentSessions } from "./usage-calculator";
import { SummarySection } from "./command-sections";

export const REPORT_CACHE_NAMESPACE = "usage-reports-v2";
export type ReportKind = "summary" | "sessions";
export type CachedReport<T> = { data: T; updatedAt: Record<string, number> };
const cache = new Cache({ namespace: REPORT_CACHE_NAMESPACE });
const summaryInFlight = new Map<string, Promise<SummaryUsageReport>>();
let sessionsInFlight: Promise<SessionUsageReport> | undefined;

function readCache<T>(kind: ReportKind, schema: z.ZodType<T>): CachedReport<T> | undefined {
  try {
    const value = cache.get(kind);
    if (!value) return undefined;
    const envelope = z
      .object({ data: z.unknown(), updatedAt: z.record(z.string(), z.number()) })
      .safeParse(JSON.parse(value));
    if (!envelope.success) return undefined;
    const parsed = schema.safeParse(envelope.data.data);
    return parsed.success ? { data: parsed.data, updatedAt: envelope.data.updatedAt } : undefined;
  } catch {
    return undefined;
  }
}

export function getReportRefreshInterval(): number {
  return Math.max(30, Number(preferences.usageLimitsRefreshInterval) || 60) * 1000;
}

export function getReportRefreshDelay(kind: ReportKind): number {
  const cached =
    kind === "summary" ? readCache(kind, SummaryUsageReportSchema) : readCache(kind, SessionUsageReportSchema);
  const needed = kind === "summary" ? getUsageCommandConfiguration().summarySections : ["sessions"];
  if (needed.length === 0) return getReportRefreshInterval();
  const oldest = Math.min(...needed.map((section) => cached?.updatedAt[section] ?? 0));
  return Math.max(100, oldest + getReportRefreshInterval() - Date.now());
}

async function loadSummaryReport(requested: SummarySection[]): Promise<SummaryUsageReport> {
  const { totals, ...report } = await usage();
  return { totals, ...Object.fromEntries(requested.map((section) => [section, report[section]])) };
}

export function getSummaryReport(
  force = false,
  requested = getUsageCommandConfiguration().summarySections,
): Promise<SummaryUsageReport | undefined> {
  const cached = readCache("summary", SummaryUsageReportSchema);
  const key = [...requested].sort().join(",");
  const pending = summaryInFlight.get(key);
  if (pending) return pending;
  const needed = requested.filter(
    (section) =>
      force || !cached?.data[section] || Date.now() - (cached.updatedAt[section] ?? 0) >= getReportRefreshInterval(),
  );
  if (needed.length === 0) return Promise.resolve(cached?.data);

  const promise = loadSummaryReport(needed)
    .then((data) => {
      // Retain other sections when visibility changes. Only fetched sections gain
      // a new timestamp; a fresh daily report cannot make an old week look fresh.
      const previous = readCache("summary", SummaryUsageReportSchema);
      const snapshot = {
        data: { ...previous?.data, ...data },
        updatedAt: { ...previous?.updatedAt, ...Object.fromEntries(needed.map((section) => [section, Date.now()])) },
      };
      cache.set("summary", JSON.stringify(snapshot));
      return snapshot.data;
    })
    .finally(() => summaryInFlight.delete(key));
  summaryInFlight.set(key, promise);
  return promise;
}

async function loadSessionReport(): Promise<SessionUsageReport> {
  const { sessions } = await usage();
  // Aggregate before trimming. Older sessions still contribute to every model's
  // cost, token count, and session count; the views cap what they display.
  return {
    sessionCount: sessions.length,
    recentSessions: getRecentSessions(sessions, 5),
    topModels: calculateModelUsage(sessions),
  };
}

export function getSessionReport(force = false): Promise<SessionUsageReport> {
  if (sessionsInFlight) return sessionsInFlight;
  const cached = readCache("sessions", SessionUsageReportSchema);
  if (!force && cached && Date.now() - (cached.updatedAt.sessions ?? 0) < getReportRefreshInterval()) {
    return Promise.resolve(cached.data);
  }
  sessionsInFlight = loadSessionReport()
    .then((data) => {
      cache.set("sessions", JSON.stringify({ data, updatedAt: { sessions: Date.now() } }));
      return data;
    })
    .finally(() => {
      sessionsInFlight = undefined;
    });
  return sessionsInFlight;
}

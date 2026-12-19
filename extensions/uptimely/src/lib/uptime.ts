import type { Monitor, MonitorConfigEntry, StatusRef, StatusSegment } from "./uptimely-client";

/**
 * Pure helpers shared by the commands, the AI tools and the Node live test.
 * No runtime imports, so plain Node can load this file directly.
 */

export type StatusKind = "up" | "degraded" | "down" | "unknown";

/**
 * Uptimely's default monitor statuses are "Operational", "Degraded" and "Offline";
 * projects can add their own. Healthy-sounding names count as up, whole-word failure
 * names as down ("Slowdown" is not "down"), maintenance/paused as unknown, and anything
 * else as degraded.
 */
export function classifyStatus(status: StatusRef | null | undefined): StatusKind {
  const name = status?.name?.trim().toLowerCase();
  if (!name) return "unknown";
  if (/^(operational|up|online|healthy|ok|available|running|active|normal)$/.test(name)) return "up";
  if (/\b(offline|down|outage|unreachable|failed|failing|failure|critical)\b/.test(name)) return "down";
  if (/\b(maintenance|paused|unknown|pending)\b/.test(name)) return "unknown";
  return "degraded";
}

/**
 * The status-history endpoint returns at most `limit` of the newest segments and does not say
 * whether more exist. When it returned a full page whose oldest segment still starts inside the
 * window, the window is only partly covered, so a "last N days" uptime would be wrong.
 */
export function isHistoryTruncated(
  segments: readonly StatusSegment[],
  limit: number,
  windowDays: number,
  now: number = Date.now(),
): boolean {
  if (segments.length < limit) return false;
  const oldest = Date.parse(segments[segments.length - 1].starts_at);
  return Number.isFinite(oldest) && oldest > now - windowDays * 24 * 60 * 60 * 1000;
}

export function isDown(monitor: Monitor): boolean {
  return classifyStatus(monitor.status) === "down";
}

/**
 * Time-weighted uptime over the window, from status-timeline segments
 * (`GET /v1/monitors/{id}/status-history`). The same rule the dashboard uses:
 * only an operational status counts as up; an open segment runs to `now`.
 * Returns null when the window holds no status data.
 */
export function computeUptimePercent(
  segments: readonly StatusSegment[],
  windowDays: number,
  now: number = Date.now(),
): number | null {
  const windowStart = now - windowDays * 24 * 60 * 60 * 1000;
  let upMs = 0;
  let totalMs = 0;
  for (const segment of segments) {
    const start = Math.max(Date.parse(segment.starts_at), windowStart);
    const end = Math.min(segment.ends_at ? Date.parse(segment.ends_at) : now, now);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const duration = end - start;
    totalMs += duration;
    if (classifyStatus(segment.status) === "up") upMs += duration;
  }
  if (totalMs === 0) return null;
  return (upMs / totalMs) * 100;
}

export function formatUptime(percent: number | null | undefined): string {
  if (percent === null || percent === undefined) return "No data";
  // Only a clean record reads 100%; a short outage must not round up to it.
  if (percent >= 100) return "100%";
  return `${Math.min(percent, 99.99).toFixed(2)}%`;
}

/** Monitor targets live only in the config export; name + type is the export's identity. */
export function targetKey(name: string, monitorType: string): string {
  return `${name.trim().toLowerCase()}\u0000${monitorType.trim().toLowerCase()}`;
}

export function targetOf(entry: MonitorConfigEntry | undefined): string | undefined {
  if (!entry) return undefined;
  if (entry.url) return entry.url;
  if (entry.host) return entry.port ? `${entry.host}:${entry.port}` : entry.host;
  return undefined;
}

export function buildTargetIndex(entries: readonly MonitorConfigEntry[]): Map<string, string> {
  const index = new Map<string, string>();
  const duplicated = new Set<string>();
  for (const entry of entries) {
    const target = targetOf(entry);
    if (!target) continue;
    const key = targetKey(entry.name, entry.monitor_type);
    if (index.has(key) || duplicated.has(key)) {
      // Two monitors share a name and type: showing no target beats showing the wrong one.
      index.delete(key);
      duplicated.add(key);
      continue;
    }
    index.set(key, target);
  }
  return index;
}

/** Words people put around a site name ("the docs site") that never identify a monitor. */
const MATCH_STOP_WORDS = new Set([
  "the",
  "a",
  "site",
  "website",
  "service",
  "monitor",
  "page",
  "server",
  "app",
  "is",
  "my",
  "our",
]);

/** Drop the scheme, a leading www. and trailing slashes so "https://www.x.com/" matches "x.com". */
function normalizeTarget(text: string): string {
  return text
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

/**
 * Case-insensitive match on name, then on target, used by the AI tool. When the whole query
 * matches nothing ("the docs site", "www.example.com/"), fall back to: every meaningful word
 * of the query appears in the monitor's name or normalized target.
 */
export function matchMonitors(monitors: readonly Monitor[], query: string, targets?: Map<string, string>): Monitor[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...monitors];
  const exact = monitors.filter((m) => m.name.toLowerCase() === needle);
  if (exact.length > 0) return exact;
  const targetOfMonitor = (m: Monitor) => targets?.get(targetKey(m.name, m.monitor_type));
  const substring = monitors.filter((m) => {
    if (m.name.toLowerCase().includes(needle)) return true;
    const target = targetOfMonitor(m);
    return target ? normalizeTarget(target).includes(normalizeTarget(needle)) : false;
  });
  if (substring.length > 0) return substring;
  const tokens = needle
    .split(/[^a-z0-9.-]+/)
    .map(normalizeTarget)
    .filter((t) => t && !MATCH_STOP_WORDS.has(t));
  if (tokens.length === 0) return [];
  return monitors.filter((m) => {
    const haystack = `${m.name.toLowerCase()} ${normalizeTarget(targetOfMonitor(m) ?? "")}`;
    return tokens.every((t) => haystack.includes(t));
  });
}

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return rest ? `${hours} h ${rest} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return `${days} d ${hours % 24} h`;
}

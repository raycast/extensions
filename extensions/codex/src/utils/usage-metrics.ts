import type { DailyUsageBucket } from "./token-usage";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import { isAbsolute, relative, sep } from "node:path";

type RecordValue = Record<string, unknown>;
export type UsageWindow = {
  id: string;
  remaining: number;
  duration?: number;
  resetsAt?: number;
};
export type SessionUsage = { total: number; recordedAt?: number };
type CreditUsage = {
  balance?: number | "unlimited";
  monthlySpend?: { used: number; limit?: number; resetsAt?: number };
};

const maxRolloutBytes = 8 * 1024 * 1024;
const maxUnixSeconds = 8_640_000_000_000;

function record(value: unknown): RecordValue | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RecordValue)
    : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

function unixSeconds(value: unknown): number | undefined {
  const timestamp = number(value);
  return timestamp && timestamp <= maxUnixSeconds ? timestamp : undefined;
}

function decode(line: string): RecordValue | undefined {
  try {
    return record(JSON.parse(line));
  } catch {
    return undefined;
  }
}

function quotaBuckets(result: unknown) {
  const response = record(result);
  const buckets = record(response?.rateLimitsByLimitId);
  return [record(buckets?.codex), record(response?.rateLimits)];
}

export function quotaWindows(result: unknown): UsageWindow[] {
  for (const bucket of quotaBuckets(result)) {
    const windows: UsageWindow[] = [];
    for (const id of ["primary", "secondary"]) {
      const window = record(bucket?.[id]);
      const used = number(window?.usedPercent);
      if (used === undefined) continue;
      windows.push({
        id,
        remaining: Math.max(0, 100 - used),
        duration: number(window?.windowDurationMins) || undefined,
        resetsAt: unixSeconds(window?.resetsAt),
      });
    }
    if (windows.length > 0) return windows;
  }
  return [];
}

function decimal(value: unknown): number | undefined {
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value)) return;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function readCredits(result: unknown): CreditUsage | undefined {
  let balance: CreditUsage["balance"];
  let monthlySpend: CreditUsage["monthlySpend"];

  for (const bucket of quotaBuckets(result)) {
    const credits = record(bucket?.credits);
    balance ??=
      credits?.unlimited === true ? "unlimited" : decimal(credits?.balance);

    const spend = record(bucket?.individualLimit);
    if (
      !monthlySpend &&
      spend &&
      (spend.unit === undefined ||
        spend.unit === null ||
        spend.unit === "credit")
    ) {
      const used = decimal(spend.used);
      if (used !== undefined) {
        monthlySpend = {
          used,
          limit: decimal(spend.limit),
          resetsAt: unixSeconds(spend.resetsAt),
        };
      }
    }
  }
  if (balance !== undefined || monthlySpend) {
    return { balance, monthlySpend };
  }
}

function parseUsageEvent(line: string): SessionUsage | undefined {
  if (!line.includes('"token_count"')) return;
  const event = decode(line);
  const payload = record(event?.payload);
  if (event?.type !== "event_msg" || payload?.type !== "token_count") return;
  const info = record(payload.info);
  const total = number(record(info?.total_token_usage)?.total_tokens);
  if (total === undefined) return;
  const timestamp =
    typeof event.timestamp === "string" ? Date.parse(event.timestamp) : NaN;
  return { total, recordedAt: number(timestamp) };
}

export async function readSessionUsage(
  path: string,
  sessionsDirectory: string,
): Promise<SessionUsage | undefined> {
  if (!isAbsolute(path) || !path.endsWith(".jsonl")) return;
  const [root, resolvedPath] = await Promise.all([
    realpath(sessionsDirectory),
    realpath(path),
  ]);
  const relativePath = relative(root, resolvedPath);
  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  )
    return;
  const file = await open(
    resolvedPath,
    constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size === 0) return;
    const start = Math.max(0, stat.size - maxRolloutBytes);
    const buffer = Buffer.allocUnsafe(stat.size - start);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
    const tail = buffer.subarray(0, bytesRead);
    let end = tail.length;

    // Drop the leading partial line when reading a long rollout's tail.
    while (end > 0) {
      const newline = tail.lastIndexOf(10, end - 1);
      if (newline < 0 && start > 0) return;
      const usage = parseUsageEvent(tail.toString("utf8", newline + 1, end));
      if (usage) return usage;
      end = newline;
    }
  } finally {
    await file.close();
  }
}

export const percent = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 1,
});
export const creditNumber = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 2,
});
export const tokenNumber = new Intl.NumberFormat();
export const weeklyMinutes = 7 * 24 * 60;

export function dialPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return "—";
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
}

export function resetCountdown(window: UsageWindow, now: number) {
  if (window.resetsAt === undefined) return;
  const seconds = Math.max(0, window.resetsAt - now / 1000);
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const duration = (window.duration ?? 0) * 60;
  const fraction =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(1, seconds / duration)
      : undefined;

  if (seconds === 0) return { label: "Due", short: "Due", fraction };
  if (days) {
    return {
      label: hours ? `${days}d ${hours}h` : `${days}d`,
      short: days > 99 ? ">99d" : `${days}d`,
      fraction,
    };
  }
  if (hours)
    return {
      label: minutes ? `${hours}h ${minutes}m` : `${hours}h`,
      short: `${hours}h`,
      fraction,
    };
  const label = minutes ? `${minutes}m` : "<1m";
  return { label, short: label, fraction };
}

export function creditBalance(balance: number | "unlimited") {
  return balance === "unlimited" ? "Unlimited" : creditNumber.format(balance);
}

export function windowTitle({ id, duration }: UsageWindow): string {
  if (!duration) return id === "primary" ? "Plan left" : "Secondary left";
  if (duration === weeklyMinutes) return "Weekly left";
  if (duration % (24 * 60) === 0) return `${duration / (24 * 60)}d left`;
  if (duration % 60 === 0) return `${duration / 60}h left`;
  return `${duration}m left`;
}

// Extrapolate the average percentage spent since this allowance window opened.
// The estimate is unreliable near the start or when usage rounds to zero.
export function estimateRunway(window: UsageWindow, now: number) {
  if (
    !window.duration ||
    !window.resetsAt ||
    !Number.isFinite(window.remaining) ||
    window.remaining <= 0
  )
    return;
  const left = window.resetsAt * 1000 - now;
  const duration = window.duration * 60_000;
  const elapsed = duration - left;
  const spent = 100 - window.remaining;
  if (
    left <= 0 ||
    elapsed < Math.max(15 * 60_000, duration * 0.05) ||
    spent < 1
  )
    return;
  const runway = (elapsed * window.remaining) / spent;
  return { lastsUntilReset: runway >= left, exhaustedAt: now + runway };
}

export function nextRefreshDelay(
  windows: UsageWindow[],
  fetchedAt: number,
  now: number,
) {
  // Ignore a reset already due when this snapshot arrived. A delayed server
  // rollover must not trigger a tight loop.
  let next = fetchedAt + 5 * 60_000;
  for (const { resetsAt } of windows) {
    if (resetsAt && resetsAt * 1000 > fetchedAt)
      next = Math.min(next, resetsAt * 1000 + 1000);
  }
  return Math.max(0, next - now);
}

export function widgetMetrics(
  style: string | undefined,
  slots: (string | undefined)[],
) {
  if (style === "dials") return ["plan", "reset"];
  if (style === "chart") return ["chart"];
  const defaults = ["plan", "reset", "credits", "session"];
  const ordered = defaults.map((fallback, index) => slots[index] ?? fallback);
  return [...new Set(ordered.filter((key) => key !== "off"))];
}

type Source = "limits" | "daily" | "session";
export type Snapshot = {
  codexHome?: string;
  // A null timestamp means the first request failed without a cached value.
  staleAt?: Partial<Record<Source, number | null>>;
  fetchedAt: number;
  windows: UsageWindow[];
  credits?: CreditUsage;
  blocked?: boolean;
  session?: SessionUsage;
  daily?: DailyUsageBucket[] | null;
};

export function mergeWidgetSnapshot(
  fresh: Snapshot,
  failed: Record<Source, boolean>,
  previous?: Snapshot,
): Snapshot {
  // Empty responses clear cached readings. Only failed requests reuse
  // a previous value, keeping its original successful fetch time.
  const prior = previous?.codexHome === fresh.codexHome ? previous : undefined;
  const staleAt: Snapshot["staleAt"] = {};
  const result = { ...fresh, staleAt };
  for (const source of ["limits", "daily", "session"] as const) {
    if (!failed[source]) continue;
    const timestamp = prior?.staleAt?.[source];
    const hasValue =
      source === "limits"
        ? prior?.blocked || prior?.windows.length || prior?.credits
        : prior?.[source];
    staleAt[source] = prior && hasValue ? (timestamp ?? prior.fetchedAt) : null;
    if (!prior) continue;
    if (source === "limits") {
      result.windows = prior.windows;
      result.credits = prior.credits;
      result.blocked = prior.blocked;
    } else if (source === "session") {
      result.session = prior.session;
    } else {
      result.daily = prior.daily;
    }
  }
  return result;
}

export function staleReadingTime(
  snapshot: Snapshot,
  key: string,
  refreshFailed: boolean,
) {
  const source =
    key === "session"
      ? "session"
      : ["today", "week", "chart"].includes(key)
        ? "daily"
        : "limits";
  const timestamp = snapshot.staleAt?.[source];
  return timestamp === undefined && refreshFailed
    ? snapshot.fetchedAt
    : timestamp;
}

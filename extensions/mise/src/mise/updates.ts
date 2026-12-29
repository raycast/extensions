import { statSync } from "node:fs";
import type { MiseStorage } from "./locate";
import type { RemovedConfigError } from "./removed";
import type { MiseVersion } from "./version";

// Raycast starts a widget from scratch each time Root Search is shown, and both checks use the network. So a count
// is reused for an hour, and a check that failed, was cut off or left tools unchecked is tried again after five minutes.
export const FRESH_MS = 60 * 60 * 1000;
export const RETRY_MS = 5 * 60 * 1000;

export type Failure = { message: string; removedConfig?: RemovedConfigError };
// `last` is the newest answer mise gave. Both times are when the check started, and `triedAt` is saved before
// mise runs, so a check cut off when Raycast is closed still counts as a try.
export type Check<T> = { triedAt: number; last?: { at: number; value: T }; failure?: Failure };
export type OutdatedCounts = { outdated: number; unchecked: number };
// `vulnerable` is missing when this mise can't audit.
export type Updates = { version?: MiseVersion; outdated: Check<OutdatedCounts>; vulnerable?: Check<number> };

export function isDue(check: Check<number | OutdatedCounts> | undefined, now: number): boolean {
  if (!check) return true;
  const { last, failure, triedAt } = check;
  // mise rejects this config before any request, and the user fixes it by editing the file.
  if (failure?.removedConfig) return true;
  if (!failure) {
    if (!last) return true;
    // Offline, `mise outdated` exits 0 and only warns about the tools it couldn't check.
    const unchecked = typeof last.value === "object" && last.value.unchecked > 0;
    if (!unchecked && now - last.at < FRESH_MS) return false;
  }
  return now - triedAt >= RETRY_MS;
}

const UPDATES_KEY = "updates";
const CHANGED_KEY = "changedAt";

type Stored = { key: string; startedAt: number; updates: Updates };

// What changes the answer and can be read without running mise. The size and time of the binary stand in for its
// version, which only mise itself can tell.
export function updatesKey(path: string, prefs: { upgradeBump: boolean; includeInactive: boolean }): string {
  const { size, mtimeMs } = statSync(path);
  return JSON.stringify([path, size, mtimeMs, prefs.upgradeBump, prefs.includeInactive]);
}

export function readUpdates(storage: MiseStorage, key: string): Updates | undefined {
  let stored: Stored;
  try {
    stored = JSON.parse(storage.get(UPDATES_KEY) ?? "null");
  } catch {
    return undefined;
  }
  // A run that started before the tools changed can save its counts after.
  const changedAt = Number(storage.get(CHANGED_KEY) ?? 0);
  return stored?.key === key && stored.startedAt > changedAt ? stored.updates : undefined;
}

export function saveUpdates(storage: MiseStorage, key: string, startedAt: number, updates: Updates): void {
  storage.set(UPDATES_KEY, JSON.stringify({ key, startedAt, updates } satisfies Stored));
}

export function dropUpdates(storage: MiseStorage, now: number): void {
  storage.set(CHANGED_KEY, String(now));
}

const UNKNOWN = "?";

export type Stat = { id: string; title: string; value: string; isStale?: boolean; tooltip?: string };
// With neither stats nor a problem, every tool is up to date.
export type Summary = { stats: Stat[]; problem?: { title: string; failure?: Failure } };

export function summarize({ outdated, vulnerable }: Updates, now: number): Summary {
  const unchecked = outdated.last?.value.unchecked ?? 0;
  const stats = [
    ...(vulnerable ? [stat("vulnerable", "Vulnerable", vulnerable, vulnerable.last?.value, now)] : []),
    stat("outdated", "Outdated", outdated, outdated.last?.value.outdated, now),
    ...(unchecked > 0 ? [stat("unchecked", "Couldn't Check", outdated, unchecked, now)] : []),
  ];
  if (!stats.some((s) => Number(s.value) > 0)) {
    if (!outdated.last) {
      return { stats: [], problem: { title: "Couldn't check outdated tools", failure: outdated.failure } };
    }
    if (vulnerable && !vulnerable.last) {
      return { stats: [], problem: { title: "Couldn't check vulnerabilities", failure: vulnerable.failure } };
    }
    if (!stats.some((s) => s.isStale)) return { stats: [] };
  }
  // A narrow card shows only the first one or two.
  const rank = ({ value }: Stat) => (value === UNKNOWN ? 1 : value === "0" ? 2 : 0);
  return { stats: stats.sort((a, b) => rank(a) - rank(b)) };
}

function stat(id: string, title: string, check: Check<unknown>, count: number | undefined, now: number): Stat {
  const { last, failure } = check;
  if (!last) return { id, title, value: UNKNOWN, tooltip: failure && `Couldn't check: ${failure.message}` };
  const isStale = failure !== undefined || now - last.at >= FRESH_MS;
  const checked = `Last checked ${ago(now - last.at)}`;
  return {
    id,
    title,
    value: String(count),
    isStale,
    tooltip: isStale ? (failure ? `${checked}. Couldn't refresh: ${failure.message}` : checked) : undefined,
  };
}

const relativeTime = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

function ago(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return relativeTime.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? relativeTime.format(-hours, "hour") : relativeTime.format(-Math.floor(hours / 24), "day");
}

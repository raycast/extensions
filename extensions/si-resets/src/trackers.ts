import { Cache } from "@raycast/api";

const API = "https://si-resets.com/api/v1/trackers";
const POLL_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const CACHE_KEY = "tracker-snapshot-v1";
const cache = new Cache();

interface ApiTracker {
  id?: unknown;
  name?: unknown;
  url?: unknown;
  stats?: { last_reset_at?: unknown } | null;
  latest_reset?: { text?: unknown } | null;
}

export interface Tracker {
  id: string;
  name: string;
  url: string;
  resetAt: number | null;
  text: string;
}

interface Snapshot {
  attemptedAt: number;
  trackers: Tracker[];
  error?: string;
}

export function readSnapshot(): Snapshot {
  const stored = cache.get(CACHE_KEY);
  if (stored) {
    try {
      return JSON.parse(stored);
    } catch {
      // A damaged cache can be replaced by the next request.
    }
  }
  return { attemptedAt: 0, trackers: [] };
}

function readTrackers(payload: unknown): Tracker[] {
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    !Array.isArray(payload.data)
  ) {
    throw new Error("si-resets.com sent data in an unexpected format.");
  }

  const trackers = new Map<string, Tracker>();
  for (const item of payload.data as (ApiTracker | null)[]) {
    if (typeof item?.id !== "string" || !/^[a-z0-9-]+$/.test(item.id)) continue;
    if (
      typeof item.name !== "string" ||
      !item.name.trim() ||
      typeof item.url !== "string"
    )
      continue;
    const url = URL.parse(item.url);
    if (!url || url.protocol !== "https:" || url.username || url.password)
      continue;
    url.searchParams.set("ref", "raycast");

    const lastReset = item.stats?.last_reset_at;
    const resetAt = typeof lastReset === "string" ? Date.parse(lastReset) : NaN;
    const text = item.latest_reset?.text;
    trackers.set(item.id, {
      id: item.id,
      name: item.name.trim().replace(/ Resets$/, ""),
      url: url.href,
      resetAt: Number.isFinite(resetAt) ? resetAt : null,
      text: typeof text === "string" ? text.trim() : "",
    });
  }
  if (!trackers.size) throw new Error("si-resets.com sent no trackers.");
  return [...trackers.values()];
}

function describeError(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "TimeoutError")
    return "si-resets.com didn't answer within 10 seconds.";
  if (error instanceof SyntaxError)
    return "si-resets.com sent a response that couldn't be read.";
  // Node's fetch reports every connection problem as "fetch failed".
  if (error.message === "fetch failed")
    return "Couldn't connect to si-resets.com. Check your internet connection.";
  return error.message;
}

async function refresh(): Promise<Snapshot> {
  const snapshot = readSnapshot();
  const now = Date.now();
  if (now - snapshot.attemptedAt < POLL_MS) return snapshot;

  // Saved before the request, so closing the command doesn't lift the limit.
  // With nothing to show yet, the next open needs a reason and a way to retry.
  const pending = { ...snapshot, attemptedAt: now };
  if (!snapshot.trackers.length)
    pending.error = "The last request was interrupted.";
  cache.set(CACHE_KEY, JSON.stringify(pending));
  let result: Snapshot;
  try {
    const response = await fetch(API, {
      credentials: "omit",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`si-resets.com returned HTTP ${response.status}.`);
    result = {
      attemptedAt: now,
      trackers: readTrackers(await response.json()),
    };
  } catch (error) {
    result = { ...pending, error: describeError(error) };
  }
  cache.set(CACHE_KEY, JSON.stringify(result));
  return result;
}

let polling: Promise<Snapshot> | undefined;

export function refreshTrackers() {
  polling ??= refresh().finally(() => {
    polling = undefined;
  });
  return polling;
}

/** Lets the next refresh run without waiting for the 15 minutes to pass. */
export function skipWait() {
  cache.set(CACHE_KEY, JSON.stringify({ ...readSnapshot(), attemptedAt: 0 }));
}

export function resetAge(resetAt: number | null, now: number) {
  if (resetAt === null || resetAt > now)
    return { label: "No reset recorded", recent: false };
  const elapsed = now - resetAt;
  const days = Math.floor(elapsed / DAY_MS);
  if (days > 0) return { label: `${days}d since last reset`, recent: false };
  const hours = Math.floor(elapsed / HOUR_MS);
  const minutes = Math.floor(elapsed / 60_000);
  const label = hours
    ? `Reset ${hours}h ago`
    : minutes
      ? `Reset ${minutes}m ago`
      : "Reset just now";
  return { label, recent: true };
}

export function announcementMarkdown(text: string) {
  // Keep quotes as plain text. Only the tracker action opens a link.
  return text
    .replace(
      /[!"#$%&'()*+,./:;<=>?@[\]\\^_`{|}~-]/g,
      (character) => `&#${character.charCodeAt(0)};`,
    )
    .split(/\r?\n/)
    .map((line) => line.trim())
    .join("  \n");
}

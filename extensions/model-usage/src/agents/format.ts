import type { Accessory } from "./types.ts";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;
/** Epoch values above this are already in milliseconds; below it they are seconds. */
const EPOCH_MS_THRESHOLD = 1e12;

const EMAIL_SHAPE = /^[^\s@<>]+@[^\s@<>]+$/;
const PLACEHOLDER_NAME = /^(?:unknown|default|n\/a)$/i;
/** A single handle: letters, digits and _ . - (any script), optionally led by @. No spaces. */
const HANDLE_SHAPE = /^@?[\p{L}\p{N}_][\p{L}\p{N}_.-]*$/u;

/** Names kept capitalized when a status label is shown in sentence case. */
const KEEP_CAPITALIZED: ReadonlySet<string> = new Set(["Go"]);

/** Prefer a sign-in email. Some profiles only supply a handle in their display-name field. */
export function accountIdentity(email?: string | null, username?: string | null): string | undefined {
  const address = email?.trim() ?? "";
  const handle = username?.trim() ?? "";
  const emailLike = [address, handle].find((candidate) => EMAIL_SHAPE.test(candidate));
  if (emailLike) return emailLike;
  const usableHandle = handle !== "" && !PLACEHOLDER_NAME.test(handle) && HANDLE_SHAPE.test(handle);
  return usableHandle ? handle : undefined;
}

function validOrNull(date: Date): Date | null {
  return Number.isNaN(date.valueOf()) ? null : date;
}

function fromEpoch(value: number): Date | null {
  if (!Number.isFinite(value)) return null;
  return validOrNull(new Date(value > EPOCH_MS_THRESHOLD ? value : value * 1000));
}

/** A date string, or epoch seconds / milliseconds written as a number string. */
export function parseDate(text: string): Date | null {
  return text ? (validOrNull(new Date(text)) ?? fromEpoch(Number(text))) : null;
}

/**
 * Time until a reset, worked out now rather than when the usage was fetched, so a cached or
 * reused result still counts down. Falls back to the text stored at fetch time.
 */
export function liveResetsIn(
  resetsAt: string | null | undefined,
  stored: string | null = null,
  now: number = Date.now(),
): string | null {
  const live = resetsAt ? formatResetTime(resetsAt, now) : "unknown";
  return live === "unknown" ? stored : live;
}

/** "2d 4h", "3h 15m", "12m", "40s"; "now" once passed; "unknown" without a readable date. */
export function formatResetTime(value: string | null, now: number = Date.now()): string {
  const resetsAt = value ? parseDate(value) : null;
  if (!resetsAt) return "unknown";
  const remainingMs = resetsAt.getTime() - now;
  return remainingMs <= 0 ? "now" : formatDuration(Math.floor(remainingMs / 1000));
}

/**
 * The share of a quota still available, 0–100, or null when the quota is unknown (a non-positive
 * or non-finite limit). An unknown quota must not read as 0% remaining: in "Used" mode that would
 * draw a full, fully consumed bar.
 */
export function getRemainingPercentOrNull(remaining: number, total: number): number | null {
  const known = Number.isFinite(remaining) && Number.isFinite(total) && total > 0;
  return known ? Math.min(100, Math.max(0, (remaining / total) * 100)) : null;
}

/** A larger unit plus the leftover smaller one, dropping the smaller one when it is zero. */
function twoUnits(major: number, majorUnit: string, minor: number, minorUnit: string): string {
  return minor > 0 ? `${major}${majorUnit} ${minor}${minorUnit}` : `${major}${majorUnit}`;
}

/** Seconds as "30s", "5m", "2h 30m" or "1d 12h". */
export function formatDuration(seconds: number): string {
  if (seconds < SECONDS_PER_MINUTE) return `${seconds}s`;
  if (seconds < SECONDS_PER_HOUR) return `${Math.floor(seconds / SECONDS_PER_MINUTE)}m`;
  if (seconds < SECONDS_PER_DAY) {
    const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
    return twoUnits(Math.floor(seconds / SECONDS_PER_HOUR), "h", minutes, "m");
  }
  const hours = Math.floor((seconds % SECONDS_PER_DAY) / SECONDS_PER_HOUR);
  return twoUnits(Math.floor(seconds / SECONDS_PER_DAY), "d", hours, "h");
}

/**
 * When the last fetch ran, as a local clock time ("9:30 PM"), or "" without one. A clock time stays
 * true as it sits on screen; a relative "5m ago" would freeze in a menu bar that can't re-render.
 */
export function formatClock(timestamp: number | undefined): string {
  return timestamp ? new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
}

/** The most recent of the given fetch timestamps, or undefined when none exist. */
export function latestTimestamp(timestamps: (number | undefined)[]): number | undefined {
  let latest: number | undefined;
  for (const candidate of timestamps) {
    const usable = typeof candidate === "number" && candidate > 0;
    if (usable && (latest === undefined || candidate > latest)) latest = candidate;
  }
  return latest;
}

/** Marks a row whose saved numbers couldn't be tied to the signed-in account. */
export function withCredentialStatus(accessory: Accessory, status?: "unverified"): Accessory {
  if (status !== "unverified") return accessory;
  const note = "Saved result: the signed-in account couldn't be checked. Refresh to update.";
  return { ...accessory, text: `${accessory.text} · Account unverified`, tooltip: `${accessory.tooltip}. ${note}` };
}

function keepOrLower(word: string, position: number): string {
  const keep = position === 0 || word === word.toUpperCase() || KEEP_CAPITALIZED.has(word);
  return keep ? word : word.toLowerCase();
}

/** "Token Expired" → "Token expired", for a card's status line. Acronyms such as "API" stay as they are. */
export function sentenceCase(label: string): string {
  return label.split(" ").map(keepOrLower).join(" ");
}

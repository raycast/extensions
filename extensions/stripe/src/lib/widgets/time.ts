/**
 * Date helpers for widgets. Stripe filters take unix seconds; "today" is the user's local calendar day.
 * No Raycast imports here, so this module is unit tested.
 */

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

/** The runtime's time zone, e.g. "Europe/Zurich". */
export const getLocalTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
const getPartsFormatter = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
};

type WallClock = { year: number; month: number; day: number; hour: number; minute: number; second: number };

/** The wall-clock time in `timeZone` at the instant `ms` (unix milliseconds). */
const wallClock = (ms: number, timeZone: string): WallClock => {
  const parts = Object.fromEntries(
    getPartsFormatter(timeZone)
      .formatToParts(new Date(ms))
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
    second: Number(parts.second),
  };
};

const wallClockDate = (ms: number, timeZone: string): string => {
  const w = wallClock(ms, timeZone);
  return `${w.year}-${w.month}-${w.day}`;
};

/** Offset of `timeZone` from UTC at the instant `ms`, in milliseconds (e.g. +3_600_000 for CET). */
const offsetAt = (ms: number, timeZone: string): number => {
  const w = wallClock(ms, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
};

/**
 * The first instant of the calendar day that contains `now` in `timeZone`, in unix seconds, for `created[gte]`.
 *
 * Handles daylight saving time: the offset is taken at the start of the day, not at `now`, so a day that changes
 * offset starts at its real midnight. Where midnight does not exist (zones that switch at 00:00), the day starts at
 * the first instant after the gap.
 */
export const startOfLocalDay = (now: Date | number, timeZone: string = getLocalTimeZone()): number => {
  const ms = typeof now === "number" ? now : now.getTime();
  const { year, month, day } = wallClock(ms, timeZone);
  const midnightAsUtc = Date.UTC(year, month - 1, day);
  // Two passes: the offset at `now` can differ from the offset at midnight on a DST day.
  let candidate = midnightAsUtc - offsetAt(ms, timeZone);
  candidate = midnightAsUtc - offsetAt(candidate, timeZone);
  const target = `${year}-${month}-${day}`;
  // Midnight skipped by a DST change: the candidate is still on the previous day. Step to the first instant after it.
  for (let i = 0; i < 12 && wallClockDate(candidate, timeZone) !== target; i++) candidate += 15 * 60 * 1000;
  return Math.floor(candidate / 1000);
};

/** `now` minus `hours`, in unix seconds. */
export const hoursAgo = (now: Date | number, hours: number): number =>
  Math.floor((typeof now === "number" ? now : now.getTime()) / 1000) - Math.round(hours * HOUR_SECONDS);

/** `now` minus `days` (24 h each), in unix seconds. */
export const daysAgo = (now: Date | number, days: number): number => hoursAgo(now, days * 24);

/**
 * How long until a deadline (unix seconds), for dispute evidence: "due in 3d", "due in 5h", "due in 20m",
 * or "overdue" once it passed. Days are rounded down, so "due in 1d" means at least 24 hours left.
 */
export const formatDueIn = (dueBy: number, now: Date | number): string => {
  const nowSeconds = Math.floor((typeof now === "number" ? now : now.getTime()) / 1000);
  const left = dueBy - nowSeconds;
  if (left <= 0) return "overdue";
  if (left >= DAY_SECONDS) return `due in ${Math.floor(left / DAY_SECONDS)}d`;
  if (left >= HOUR_SECONDS) return `due in ${Math.floor(left / HOUR_SECONDS)}h`;
  return `due in ${Math.max(1, Math.floor(left / 60))}m`;
};

/** How long ago `at` (unix seconds) was: "3d ago", "5h ago", "20m ago", "just now". */
export const formatAgo = (at: number, now: Date | number): string => {
  const nowSeconds = Math.floor((typeof now === "number" ? now : now.getTime()) / 1000);
  const elapsed = nowSeconds - at;
  if (elapsed >= DAY_SECONDS) return `${Math.floor(elapsed / DAY_SECONDS)}d ago`;
  if (elapsed >= HOUR_SECONDS) return `${Math.floor(elapsed / HOUR_SECONDS)}h ago`;
  if (elapsed >= 60) return `${Math.floor(elapsed / 60)}m ago`;
  return "just now";
};

/** Short "Updated 14:05" / "Updated 9 Dec, 14:05" text for a stale tooltip. `at` is unix milliseconds. */
export const formatUpdatedAt = (at: number, now: Date | number, locale?: string): string => {
  const nowMs = typeof now === "number" ? now : now.getTime();
  const sameDay = new Date(at).toDateString() === new Date(nowMs).toDateString();
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(at);
  if (sameDay) return `Updated ${time}`;
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(at);
  return `Updated ${date}, ${time}`;
};

/** "Thu, 11 Dec"-style short date for a payout arrival date (unix seconds), in the runtime's time zone. */
export const formatShortDate = (unixSeconds: number, locale?: string, timeZone?: string): string =>
  new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone }).format(
    unixSeconds * 1000,
  );

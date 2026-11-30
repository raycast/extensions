const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Time since `sinceMs`: "just now" under a minute, then "5m ago", "3h ago",
 * "2d ago". Values are floored, so 59m 59s is still "59m ago", and a start in
 * the future counts as "just now".
 */
export function formatSince(sinceMs: number, nowMs: number): string {
  const elapsed = Math.max(0, nowMs - sinceMs);
  if (elapsed < MINUTE_MS) return "just now";
  if (elapsed < HOUR_MS) return `${Math.floor(elapsed / MINUTE_MS)}m ago`;
  if (elapsed < DAY_MS) return `${Math.floor(elapsed / HOUR_MS)}h ago`;
  return `${Math.floor(elapsed / DAY_MS)}d ago`;
}

/** Time left until `targetMs`: "due now" within a minute, then "in 5m", "in 3h", "in 2d". */
export function formatUntil(targetMs: number, nowMs: number): string {
  const remaining = targetMs - nowMs;
  if (remaining < MINUTE_MS) return "due now";
  if (remaining < HOUR_MS) return `in ${Math.floor(remaining / MINUTE_MS)}m`;
  if (remaining < DAY_MS) return `in ${Math.floor(remaining / HOUR_MS)}h`;
  return `in ${Math.floor(remaining / DAY_MS)}d`;
}

/**
 * A timestamp as "Nov 30, 2026, 4:30 PM", in the zone Orca saved with the
 * automation. A zone Intl does not know falls back to the local one.
 */
export function formatDateTime(
  epochMs: number,
  timeZone?: string | null,
): string {
  const date = new Date(epochMs);
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat("en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(date);
    } catch {
      // Not an IANA zone: use the local one.
    }
  }
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

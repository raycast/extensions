/** Pure formatting helpers; no Raycast imports so they can be unit-tested. */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days between an ISO date and now; undefined for a missing or invalid date. */
export function daysSince(date: string | undefined, now: Date = new Date()): number | undefined {
  if (!date) return undefined;
  const time = Date.parse(date);
  if (Number.isNaN(time)) return undefined;
  return Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
}

/** "today", "yesterday", "35 days ago" */
export function relativeDays(days: number | undefined): string {
  if (days === undefined) return "";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/** "9 Nov 2026"; the feed's dates are UTC midnights, so format in UTC to avoid showing the day before. */
export function formatDate(date: string | undefined): string {
  if (!date) return "";
  const time = Date.parse(date);
  if (Number.isNaN(time)) return date;
  return new Date(time).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "16.6 GB" */
export function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${value >= 100 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

/** Compares dotted version numbers: compareVersions("26.10", "26.9") > 0. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map((part) => parseInt(part, 10) || 0);
  const right = b.split(".").map((part) => parseInt(part, 10) || 0);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export const DAY_MS = 24 * 60 * 60 * 1000;

/** A scan this old is out of date: the menu bar scans again, and the widget marks its numbers stale. */
export const STALE_MS = DAY_MS;

/** Whether a scan run at `scannedAt` is out of date; one without a timestamp, or no scan at all, is. */
export function isStale(scannedAt: number | undefined, now: number): boolean {
  return scannedAt === undefined || now - scannedAt >= STALE_MS;
}

/** The menu bar's "Last scan" label: "never", "just now", "5m ago", "3h ago", "2d ago". */
export function scanAgeLabel(scannedAt: number | undefined, now: number): string {
  if (scannedAt === undefined) return "never";
  const minutes = Math.floor((now - scannedAt) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** A scan holds its lease this long at most, so one killed mid-way frees it for a later run. */
export const SCAN_LEASE_MS = 5 * 60 * 1000;

/** Whether a lease taken at `since` still stops another launch from scanning. */
export function leaseHeld(since: number | undefined, now: number): boolean {
  return since !== undefined && now >= since && now - since < SCAN_LEASE_MS;
}

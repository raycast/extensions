import type { CachedScan, DiskSpace, ScanResult } from "../types";
import { isSafeToClean } from "./cleaner";
import { formatBytes } from "./disk";
import { DAY_MS, isStale } from "./scan-age";

/** How full the disk is, which picks the ring's color. */
export type DiskTone = "normal" | "high" | "critical";

/** One `Widget.Stats.Item`, everything it shows; the ring's color comes from `tone`. */
export type StatsItem = {
  id: "reclaimable" | "safe" | "disk";
  title: string;
  value: string;
  tooltip: string;
  isStale?: boolean;
  fraction?: number;
  tone?: DiskTone;
};

export type EmptyState = { title: string; subtitle: string };

/** What the card shows: its items, most important first, and its text when it has none. */
export type Card = { items: StatsItem[]; empty: EmptyState };

export const NO_SCAN: EmptyState = { title: "No scan yet", subtitle: "Scan Caches to see what you can reclaim" };
export const UNREADABLE: EmptyState = { title: "Can't read the last scan", subtitle: "Scan Caches to scan again" };

/**
 * When the scan ran: "14:05" today, "10 Dec 23:00" (in the user's locale) within a day, "3 days
 * ago" past that. Exact times rather than "5m ago", so the card renders again only when the scan
 * changes, at most once a day otherwise: a new render expires the action the user is about to pick.
 */
export function scannedLabel(scannedAt: number | undefined, now: number): string {
  if (scannedAt === undefined) return "at an unknown time";
  if (isStale(scannedAt, now)) {
    const days = Math.floor((now - scannedAt) / DAY_MS);
    return days === 1 ? "1 day ago" : `${days} days ago`;
  }
  const at = new Date(scannedAt);
  const time = at.toLocaleTimeString(undefined, { timeStyle: "short" });
  if (at.toDateString() === new Date(now).toDateString()) return time;
  return `${at.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`;
}

function itemCount(n: number): string {
  return n === 1 ? "1 item" : `${n} items`;
}

/** From 85% used the ring turns orange, from 95% red. */
export function diskTone(percentUsed: number): DiskTone {
  if (percentUsed >= 95) return "critical";
  if (percentUsed >= 85) return "high";
  return "normal";
}

/**
 * Free space, with the used part as the ring, rounded to a percent: a card left open renders again
 * when that percent or the free space as shown changes, not on every byte written.
 */
export function diskItem({ free, total }: DiskSpace): StatsItem {
  const used = total > 0 ? Math.min(Math.max((total - free) / total, 0), 1) : 0;
  const percent = Math.round(used * 100);
  return {
    id: "disk",
    title: "Disk free",
    value: formatBytes(free),
    fraction: percent / 100,
    tone: diskTone(percent),
    tooltip: `${formatBytes(free)} free of ${formatBytes(total)} · ${percent}% used`,
  };
}

/**
 * The card for the cached scan and the disk: Reclaimable, Safe to clean, Disk free, in the order a
 * narrow card keeps them. Before the first scan the card is empty, with Scan Caches as its action.
 * Safe to clean counts what Clean Safe Caches removes, so a cache whose tool is missing is left out.
 */
export function widgetCard(scan: CachedScan | null, disk: DiskSpace | undefined, now: number): Card {
  if (!scan) return { items: [], empty: NO_SCAN };
  const isStaleScan = isStale(scan.scannedAt, now);
  const when = `scanned ${scannedLabel(scan.scannedAt, now)}`;
  const scanItem = (id: StatsItem["id"], title: string, results: ScanResult[]): StatsItem => ({
    id,
    title,
    value: formatBytes(results.reduce((sum, r) => sum + r.size, 0)),
    isStale: isStaleScan,
    tooltip: `${itemCount(results.length)} · ${when}`,
  });
  const items = [
    scanItem(
      "reclaimable",
      "Reclaimable",
      scan.results.filter((r) => r.size > 0),
    ),
    scanItem("safe", "Safe to clean", scan.results.filter(isSafeToClean)),
  ];
  if (disk) items.push(diskItem(disk));
  return { items, empty: NO_SCAN };
}

/** Whether two cards show the same, so the widget can keep the render it has. */
export function sameCard(a: Card, b: Card): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

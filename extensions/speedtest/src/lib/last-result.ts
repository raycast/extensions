import { HistoryEntry } from "./history";
import { pingToString, speedToString } from "./utils";

const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

const ageInMs = (last: HistoryEntry, now: Date) => now.getTime() - new Date(last.date).getTime();

export function isStale(last: HistoryEntry, now: Date): boolean {
  return ageInMs(last, now) > STALE_AFTER_MS;
}

function formatAge(last: HistoryEntry, now: Date): string {
  const minutes = Math.max(0, Math.floor(ageInMs(last, now) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

const testedAt = (last: HistoryEntry) =>
  new Date(last.date).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function lastResultTooltip(last: HistoryEntry, now: Date): string {
  return [
    `Tested ${testedAt(last)} (${formatAge(last, now)})`,
    last.server && `Server: ${last.server}`,
    last.isp && `ISP: ${last.isp}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function lastResultSummary(last: HistoryEntry): string {
  return [
    `Download: ${speedToString(last.download)}`,
    `Upload: ${speedToString(last.upload)}`,
    `Ping: ${pingToString(last.ping)}`,
    last.server && `Server: ${last.server}`,
    last.isp && `ISP: ${last.isp}`,
    `Tested: ${testedAt(last)}`,
    last.url && `Result: ${last.url}`,
  ]
    .filter(Boolean)
    .join("; ");
}

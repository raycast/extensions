import { Cache } from "@raycast/api";
import { SpeedtestResult } from "./speedtest.types";
import { pingToString, speedToString } from "./utils";

/** The last finished test, kept so the "Last Speed Test" widget can show it without running a new one. */
type LastResult = {
  download: number; // bytes per second, as reported by the CLI
  upload: number;
  ping: number; // ms
  isp?: string;
  server?: string;
  url?: string;
  finishedAt: string; // ISO date
};

const KEY = "last-result";
const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

// Own namespace: a Cache instance keeps its whole journal in memory and rewrites it on `set`, so the
// command's root cache (the "view" key) would drop a key written by another instance.
// A new instance reads the journal from disk when it is created, so each read sees the latest save.
const lastResultCache = () => new Cache({ namespace: "last-result" });

/** Save a successful result. Never throws: a full disk must not fail the test itself. */
export function saveLastResult(result: SpeedtestResult, timestamp?: string) {
  if (result.error || !result.download?.bandwidth || !result.upload?.bandwidth) return;
  const date = new Date(timestamp ?? Date.now());
  const last: LastResult = {
    download: result.download.bandwidth,
    upload: result.upload.bandwidth,
    ping: result.ping?.latency ?? 0,
    isp: result.isp || undefined,
    server: [result.server?.name, result.server?.location].filter(Boolean).join(", ") || undefined,
    url: result.result?.url || undefined,
    finishedAt: (isNaN(date.getTime()) ? new Date() : date).toISOString(),
  };
  try {
    lastResultCache().set(KEY, JSON.stringify(last));
  } catch (error) {
    console.error("Could not save the last speed test", error);
  }
}

export function readLastResult(): LastResult | undefined {
  try {
    const value = JSON.parse(lastResultCache().get(KEY) ?? "null") as Partial<LastResult> | null;
    const valid =
      typeof value?.download === "number" &&
      typeof value.upload === "number" &&
      typeof value.ping === "number" &&
      typeof value.finishedAt === "string" &&
      !isNaN(new Date(value.finishedAt).getTime());
    return valid ? (value as LastResult) : undefined;
  } catch {
    return undefined;
  }
}

export function isStale(last: LastResult, now: Date): boolean {
  return now.getTime() - new Date(last.finishedAt).getTime() > STALE_AFTER_MS;
}

function formatAge(last: LastResult, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(last.finishedAt).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

const testedAt = (last: LastResult) =>
  new Date(last.finishedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function lastResultTooltip(last: LastResult, now: Date): string {
  return [
    `Tested ${testedAt(last)} (${formatAge(last, now)})`,
    last.server && `Server: ${last.server}`,
    last.isp && `ISP: ${last.isp}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function lastResultSummary(last: LastResult): string {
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

import { LocalStorage } from "@raycast/api";
import type { CachedScan, ScanResult } from "../types";
import { isStale, leaseHeld } from "./scan-age";

const CACHE_KEY = "scan-results";
const CACHE_TIMESTAMP_KEY = "scan-timestamp";
/** `<ms since the epoch>:<random>`: the time comes first, so it reads back as a timestamp. */
const SCAN_LEASE_KEY = "scan-lease";
/** How long a claim waits before reading its lease back, so a launch that claimed at the same moment has written. */
const LEASE_SETTLE_MS = 250;

async function getCachedResults(): Promise<ScanResult[] | null> {
  return parseResults(await LocalStorage.getItem<string>(CACHE_KEY));
}

function parseResults(raw: string | undefined): ScanResult[] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ScanResult[]) : null;
  } catch {
    return null;
  }
}

export async function setCachedResults(results: ScanResult[]): Promise<void> {
  await LocalStorage.setItem(CACHE_KEY, JSON.stringify(results));
  await LocalStorage.setItem(CACHE_TIMESTAMP_KEY, String(Date.now()));
}

/** A timestamp stored under `key`, in ms since the epoch; undefined when missing or unreadable. */
async function getTimestamp(key: string): Promise<number | undefined> {
  const ts = await LocalStorage.getItem<string>(key);
  const parsed = ts ? parseInt(ts, 10) : NaN;
  return Number.isNaN(parsed) ? undefined : parsed;
}

/** The cached scan with its timestamp, or null before the first scan. */
export async function getCachedScan(): Promise<CachedScan | null> {
  const [results, scannedAt] = await Promise.all([getCachedResults(), getTimestamp(CACHE_TIMESTAMP_KEY)]);
  return results ? { results, scannedAt } : null;
}

/**
 * Stores a scan started at `startedAt`, unless Scan Caches or Clean Safe Caches stored one since:
 * a slow scan never overwrites a fresher one. Returns the scan now stored.
 */
export async function storeScan(results: ScanResult[], startedAt: number): Promise<CachedScan> {
  const stored = await getCachedScan();
  if (stored?.scannedAt !== undefined && stored.scannedAt > startedAt) return stored;
  await setCachedResults(results);
  return { results, scannedAt: Date.now() };
}

/**
 * Rewrites the cached scan's results, keeping its timestamp. A scan stored after the read is left as
 * it is, rather than replaced by older results under its newer timestamp; LocalStorage has no
 * compare-and-set, so the check narrows the window to a single write.
 */
export async function updateCachedResults(update: (results: ScanResult[]) => ScanResult[]): Promise<void> {
  const raw = await LocalStorage.getItem<string>(CACHE_KEY);
  const results = parseResults(raw);
  if (!results) return;
  const next = JSON.stringify(update(results));
  if ((await LocalStorage.getItem<string>(CACHE_KEY)) !== raw) return;
  await LocalStorage.setItem(CACHE_KEY, next);
}

/**
 * Runs `scan` under the scan lease, so the menu bar's background run and the menu opened by hand
 * do not scan at once: launches share no memory, so the lease lives in LocalStorage. Returns
 * undefined, without scanning, while another launch holds it; a lease left by a launch killed
 * mid-scan expires on its own. Scan Caches and Clean Safe Caches, which the user starts, scan
 * without it.
 */
export async function withScanLease<T>(scan: () => Promise<T>): Promise<T | undefined> {
  const now = Date.now();
  if (leaseHeld(await getTimestamp(SCAN_LEASE_KEY), now)) return undefined;
  const lease = `${now}:${Math.random().toString(36).slice(2)}`;
  await LocalStorage.setItem(SCAN_LEASE_KEY, lease);
  // two launches that both found no lease both wrote one: only the last writer scans
  await new Promise((resolve) => setTimeout(resolve, LEASE_SETTLE_MS));
  if ((await LocalStorage.getItem<string>(SCAN_LEASE_KEY)) !== lease) return undefined;
  try {
    return await scan();
  } finally {
    // unless it expired and another launch has claimed the scan since
    if ((await LocalStorage.getItem<string>(SCAN_LEASE_KEY)) === lease) await LocalStorage.removeItem(SCAN_LEASE_KEY);
  }
}

/** How a menu bar run ended: the stored scan was recent, it scanned, another launch was scanning, or the scan failed. */
export type RefreshOutcome = "recent" | "scanned" | "skipped" | "failed";

/**
 * The menu bar's refresh: shows the stored scan at once, then, once it is a day old, scans under
 * the lease and stores the result. `onScanning` is true only while this launch scans, so a run
 * that finds another launch scanning leaves nothing busy. Never rejects.
 */
export async function refreshStaleScan(
  scan: () => Promise<ScanResult[]>,
  onScan: (scan: CachedScan | null) => void,
  onScanning: (scanning: boolean) => void,
): Promise<RefreshOutcome> {
  try {
    const stored = await getCachedScan();
    onScan(stored);
    if (!isStale(stored?.scannedAt, Date.now())) return "recent";
    const fresh = await withScanLease(async () => {
      onScanning(true);
      const startedAt = Date.now();
      return storeScan(await scan(), startedAt);
    });
    if (!fresh) return "skipped";
    onScan(fresh);
    return "scanned";
  } catch (error) {
    console.error("Cannot refresh the stored scan:", error);
    return "failed";
  } finally {
    onScanning(false);
  }
}

import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { randomUUID } from "crypto";
import { SpeedtestResult } from "./speedtest.types";

const HISTORY_KEY_PREFIX = "speedtest-history:";
const DEFAULT_HISTORY_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One finished speed test, as kept on this computer. Speeds are in bytes per second. */
export type HistoryEntry = {
  id: string;
  date: string;
  download: number;
  upload: number;
  ping: number;
  jitter: number;
  packetLoss: number;
  isp: string;
  server: string;
  url?: string;
};

export function historyIsOff(): boolean {
  return getPreferenceValues<Preferences>().historySize === "0";
}

function wholeNumber(value: string, label: string, min: number, max: number): number {
  const number = Number(value);
  if (!/^\d+$/.test(value) || number < min || number > max) {
    throw new Error(`${label} must be a whole number from ${min} to ${max}. Check the extension preferences.`);
  }
  return number;
}

function readLimits({ historySize, historyCustomSize, historyRetentionDays }: Preferences) {
  const size =
    historySize === "custom"
      ? wholeNumber(historyCustomSize?.trim() ?? "", "Custom History Size", 1, 1000)
      : historySize === "0" || historySize === "10" || historySize === "100"
        ? Number(historySize)
        : DEFAULT_HISTORY_SIZE;
  const maxAgeDays = wholeNumber(historyRetentionDays?.trim() || "0", "History Retention Days", 0, 3650);
  return { size, maxAgeDays };
}

type StoredEntry = { key: string; entry: HistoryEntry; time: number };

function historyKeys(items: LocalStorage.Values): string[] {
  return Object.keys(items).filter((key) => key.startsWith(HISTORY_KEY_PREFIX));
}

async function readHistory(): Promise<StoredEntry[]> {
  const items = await LocalStorage.allItems();
  const records = historyKeys(items).flatMap((key) => {
    const value = items[key];
    if (typeof value !== "string") return [];
    try {
      const entry: HistoryEntry = JSON.parse(value);
      if (typeof entry?.id !== "string" || typeof entry.date !== "string") return [];
      const time = Date.parse(entry.date);
      return Number.isFinite(time) ? [{ key, entry, time }] : [];
    } catch {
      return [];
    }
  });
  return records.sort((a, b) => b.time - a.time || a.key.localeCompare(b.key));
}

async function removeEntries(keys: string[]): Promise<void> {
  const batchSize = 50;
  for (let i = 0; i < keys.length; i += batchSize) {
    await Promise.all(keys.slice(i, i + batchSize).map((key) => LocalStorage.removeItem(key)));
  }
}

function applyLimits(records: StoredEntry[], { size, maxAgeDays }: ReturnType<typeof readLimits>, now: Date) {
  const cutoff = now.getTime() - maxAgeDays * DAY_MS;
  const retained: HistoryEntry[] = [];
  const remove: string[] = [];
  const seen = new Set<string>();
  for (const { key, entry, time } of records) {
    const expired = maxAgeDays > 0 && time <= cutoff;
    const overCapacity = size > 0 && retained.length >= size;
    if (expired || overCapacity || seen.has(entry.id)) {
      remove.push(key);
    } else {
      retained.push(entry);
      seen.add(entry.id);
    }
  }
  return { retained, remove };
}

async function pruneHistory(limits: ReturnType<typeof readLimits>, now: Date): Promise<HistoryEntry[]> {
  const { retained, remove } = applyLimits(await readHistory(), limits, now);
  await removeEntries(remove);
  return retained;
}

/** The newest entry within both limits. Unlike `loadHistory`, it never removes anything. */
export async function readNewestEntry(now = new Date()): Promise<HistoryEntry | undefined> {
  const limits = readLimits(getPreferenceValues<Preferences>());
  return applyLimits(await readHistory(), limits, now).retained[0];
}

/** Apply both limits to stored entries even when the user does not run another test. */
export async function loadHistory(): Promise<HistoryEntry[]> {
  return pruneHistory(readLimits(getPreferenceValues<Preferences>()), new Date());
}

/** Adds a finished test at the top and drops the oldest ones beyond the history size. */
export async function saveToHistory(result: SpeedtestResult, now = new Date()): Promise<void> {
  if (result.error) return;
  const preferences = getPreferenceValues<Preferences>();
  if (preferences.historySize === "0") return;

  const limits = readLimits(preferences);
  const localId = randomUUID();
  const entry: HistoryEntry = {
    id: result.result.id || localId,
    date: now.toISOString(),
    download: result.download.bandwidth,
    upload: result.upload.bandwidth,
    ping: result.ping.latency,
    jitter: result.ping.jitter,
    packetLoss: result.packetLoss,
    isp: result.isp,
    server: [result.server.name, result.server.location].filter(Boolean).join(", "),
    url: result.result.url || undefined,
  };
  // Each save has a unique storage key. A prune or clear holding an older snapshot
  // cannot overwrite this result, including when a result ID is seen more than once.
  await LocalStorage.setItem(HISTORY_KEY_PREFIX + localId, JSON.stringify(entry));
  await pruneHistory(limits, now);
}

export async function removeFromHistory(id: string): Promise<void> {
  const records = await readHistory();
  await removeEntries(records.filter(({ entry }) => entry.id === id).map(({ key }) => key));
}

export async function clearHistory(): Promise<void> {
  // Clear the snapshot. Results saved after that snapshot are fresh entries.
  await removeEntries(historyKeys(await LocalStorage.allItems()));
}

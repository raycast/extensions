import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { SpeedtestResult } from "./speedtest.types";

const HISTORY_KEY = "history";
const DEFAULT_HISTORY_SIZE = 50;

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

/** How many tests to keep, from the "History Size" preference. 0 turns history off. */
export function historySize(): number {
  const size = Number(getPreferenceValues<Preferences>().historySize);
  return Number.isInteger(size) && size >= 0 ? size : DEFAULT_HISTORY_SIZE;
}

/** Saved tests, newest first, capped to the History Size preference (kept as is while it is Off). */
export async function loadHistory(): Promise<HistoryEntry[]> {
  const entries = await readHistory();
  const size = historySize();
  return size > 0 ? entries.slice(0, size) : entries;
}

async function readHistory(): Promise<HistoryEntry[]> {
  const raw = await LocalStorage.getItem<string>(HISTORY_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((e): e is HistoryEntry => !!e && typeof e.id === "string") : [];
  } catch {
    return [];
  }
}

async function storeHistory(entries: HistoryEntry[]): Promise<void> {
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(entries));
}

/** Adds a finished test at the top and drops the oldest ones beyond the history size. */
export async function saveToHistory(result: SpeedtestResult, now = new Date()): Promise<void> {
  const size = historySize();
  if (size === 0 || result.error) {
    return;
  }
  const id = result.result.id || now.toISOString();
  const entry: HistoryEntry = {
    id,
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
  const existing = await readHistory();
  await storeHistory([entry, ...existing.filter((e) => e.id !== id)].slice(0, size));
}

export async function removeFromHistory(id: string): Promise<void> {
  await storeHistory((await readHistory()).filter((e) => e.id !== id));
}

export async function clearHistory(): Promise<void> {
  await LocalStorage.removeItem(HISTORY_KEY);
}

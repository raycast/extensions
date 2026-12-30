import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { getSearchRow } from "./resultUtils";
import { isSearchMode, SearchMode, SearchResult } from "./types";

const HISTORY_KEY = "history";
const HISTORY_LIMIT = 255;

export function isHistoryEnabled() {
  return getPreferenceValues<Preferences>().rememberSearchHistory;
}

export async function readHistory(): Promise<SearchResult[]> {
  if (!isHistoryEnabled()) {
    return [];
  }

  const stored = await LocalStorage.getItem(HISTORY_KEY);
  if (!stored || typeof stored !== "string") {
    return [];
  }

  let items: unknown;
  try {
    items = JSON.parse(stored);
  } catch (error) {
    console.error("Could not parse search history", error);
    return [];
  }
  if (!Array.isArray(items)) {
    return [];
  }

  const entries: SearchResult[] = [];
  for (const item of items) {
    const entry = normalizeHistoryEntry(item);
    if (entry) {
      entries.push(entry);
    }
  }
  return firstPerUrl(entries).slice(0, HISTORY_LIMIT);
}

/** Returns `history` with `result` first, searched in `mode`, one entry per URL, capped. */
export function prependToHistory(history: SearchResult[], result: SearchResult, mode: SearchMode): SearchResult[] {
  const entry = normalizeHistoryEntry({ ...result, mode });
  if (!entry) {
    return history;
  }
  return [entry, ...history.filter((item) => item.url !== entry.url)].slice(0, HISTORY_LIMIT);
}

export function withoutUrl(history: SearchResult[], url: string): SearchResult[] {
  return history.filter((item) => item.url !== url);
}

export async function addToHistory(result: SearchResult, mode: SearchMode): Promise<void> {
  if (!isHistoryEnabled()) {
    return;
  }
  const latestStoredHistory = await readHistory();
  await writeHistory(prependToHistory(latestStoredHistory, result, mode));
}

export async function removeFromHistory(url: string): Promise<void> {
  if (!isHistoryEnabled()) {
    return;
  }
  const latestStoredHistory = await readHistory();
  await writeHistory(withoutUrl(latestStoredHistory, url));
}

export async function clearHistory() {
  await LocalStorage.removeItem(HISTORY_KEY);
}

async function writeHistory(items: SearchResult[]) {
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

function firstPerUrl(items: SearchResult[]): SearchResult[] {
  const seenUrls = new Set<string>();
  const unique: SearchResult[] = [];
  for (const item of items) {
    if (!seenUrls.has(item.url)) {
      seenUrls.add(item.url);
      unique.push(item);
    }
  }
  return unique;
}

function normalizeHistoryEntry(item: Partial<SearchResult> | null): SearchResult | null {
  if (!item || typeof item !== "object") {
    return null;
  }
  const mode = isSearchMode(item.mode) ? item.mode : undefined;
  if (item.isNavigation && typeof item.url === "string") {
    const query = typeof item.query === "string" ? item.query : item.url;
    return { ...item, url: item.url, query, isHistory: true, mode };
  }
  const row = typeof item.query === "string" ? getSearchRow(item.query) : null;
  return row ? { ...row, isHistory: true, mode } : null;
}

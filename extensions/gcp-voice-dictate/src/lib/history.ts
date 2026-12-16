import {
  clearHistoryEntries,
  deleteHistoryEntry,
  readHistoryEntries,
  updateHistoryEntry,
} from "swift:../../swift/overlay-helper";
import { BASE_DIR } from "./constants";
import { DictationHistoryItem } from "./types";

export async function loadHistory(): Promise<DictationHistoryItem[]> {
  return readHistoryEntries(BASE_DIR);
}

export async function getLatestHistoryItem(): Promise<DictationHistoryItem | undefined> {
  const items = await loadHistory();
  return items[0];
}

export async function updateHistoryItemCleanText(
  id: string,
  newCleanText: string,
  cleanupStyle?: string,
): Promise<DictationHistoryItem[]> {
  return updateHistoryEntry(BASE_DIR, id, newCleanText, cleanupStyle);
}

export async function deleteHistoryItem(id: string): Promise<DictationHistoryItem[]> {
  return deleteHistoryEntry(BASE_DIR, id);
}

export async function clearHistory(): Promise<void> {
  await clearHistoryEntries(BASE_DIR);
}

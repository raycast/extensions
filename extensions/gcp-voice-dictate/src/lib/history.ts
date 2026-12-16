import fs from "node:fs";
import path from "node:path";
import { BASE_DIR, HISTORY_PATH, LEGACY_BASE_DIR } from "./constants";
import { DictationHistoryItem } from "./types";

function ensureDirAndMigrateIfNeeded(): void {
  fs.mkdirSync(BASE_DIR, { recursive: true });
  if (!fs.existsSync(HISTORY_PATH)) {
    const legacyHistory = path.join(LEGACY_BASE_DIR, "history.json");
    if (fs.existsSync(legacyHistory)) {
      try {
        fs.copyFileSync(legacyHistory, HISTORY_PATH);
        fs.chmodSync(HISTORY_PATH, 0o600);
      } catch {
        // Ignore non-fatal legacy migration error
      }
    }
  }
}

export function loadHistory(): DictationHistoryItem[] {
  try {
    ensureDirAndMigrateIfNeeded();
    if (!fs.existsSync(HISTORY_PATH)) {
      return [];
    }
    const raw = fs.readFileSync(HISTORY_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed as DictationHistoryItem[];
  } catch {
    return [];
  }
}

function saveHistory(items: DictationHistoryItem[]): void {
  ensureDirAndMigrateIfNeeded();
  const tmpPath = `${HISTORY_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(items, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  fs.renameSync(tmpPath, HISTORY_PATH);
}

export function getLatestHistoryItem(): DictationHistoryItem | undefined {
  const items = loadHistory();
  return items[0];
}

export function updateHistoryItemCleanText(
  id: string,
  newCleanText: string,
  cleanupStyle?: string,
): DictationHistoryItem[] {
  const trimmed = newCleanText.trim();
  const wordCount = trimmed.length > 0 ? trimmed.split(/\s+/).length : 0;
  const items = loadHistory().map((item) =>
    item.id === id
      ? {
          ...item,
          cleanText: trimmed,
          wordCount,
          cleanupStyle: cleanupStyle ?? item.cleanupStyle,
        }
      : item,
  );
  saveHistory(items);
  return items;
}

export function deleteHistoryItem(id: string): DictationHistoryItem[] {
  const items = loadHistory().filter((item) => item.id !== id);
  saveHistory(items);
  return items;
}

export function clearHistory(): void {
  saveHistory([]);
}

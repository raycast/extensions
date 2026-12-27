import { LocalStorage } from "@raycast/api";
import { STORAGE_KEY } from "./types";
import type { Shortcut } from "./types";
import { normalizeShortcut } from "./schema";

export {
  categoryExists,
  generateId,
  normalizeShortcut,
  validateShortcut,
  parseJsonImport,
  distinctCategories,
  mergeShortcuts,
  isDuplicate,
  resolveCategory,
  swapPinnedShortcuts,
} from "./schema";

const CORRUPT_KEY = `${STORAGE_KEY}.corrupt`;

export async function loadShortcuts(): Promise<Shortcut[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Expected a list of shortcuts");
    const normalized = parsed.map(normalizeShortcut);
    const needsRepair = parsed.some(
      (item) =>
        !(
          typeof item === "object" &&
          item !== null &&
          typeof (item as { id?: unknown }).id === "string" &&
          (item as { id: string }).id.length > 0
        )
    );
    if (needsRepair) await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  } catch {
    await LocalStorage.setItem(CORRUPT_KEY, raw);
    throw new Error(`Stored shortcuts were unreadable. Raw payload backed up under ${CORRUPT_KEY}.`);
  }
}

export async function saveShortcuts(items: Shortcut[]): Promise<void> {
  const normalized = items.map(normalizeShortcut);
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
}

import { LocalStorage } from "@raycast/api";

const MAX_HISTORY_ITEMS = 20;
export const MIN_SLOT_ID = 1;
export const MAX_SLOT_ID = 5;

export async function getHistory(key: string): Promise<string[]> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function pushHistory(key: string, value: string): Promise<void> {
  if (!value) {
    return;
  }
  const existing = await getHistory(key);
  const next = [value, ...existing.filter((x) => x !== value)].slice(0, MAX_HISTORY_ITEMS);
  await LocalStorage.setItem(key, JSON.stringify(next));
}

export async function clearHistory(keys: readonly string[]): Promise<void> {
  await Promise.all(keys.map((k) => LocalStorage.removeItem(k)));
}

export function parseSlotId(raw: string | undefined): number {
  const text = raw?.trim() || String(MIN_SLOT_ID);
  const id = /^\d+$/.test(text) ? Number(text) : Number.NaN;
  if (!Number.isInteger(id) || id < MIN_SLOT_ID || id > MAX_SLOT_ID) {
    throw new Error(`Text Slot must be a number between ${MIN_SLOT_ID} and ${MAX_SLOT_ID}.`);
  }
  return id;
}

function slotKey(slotId: number): string {
  return `textSlot.${slotId}`;
}

export async function getTextSlot(slotId: number): Promise<string> {
  return (await LocalStorage.getItem<string>(slotKey(slotId))) ?? "";
}

export async function setTextSlot(slotId: number, content: string): Promise<void> {
  await LocalStorage.setItem(slotKey(slotId), content);
}

import { LocalStorage } from "@raycast/api";

const MAX_HISTORY_ITEMS = 20;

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

export async function clearHistory(keysCsv: string): Promise<void> {
  const keys = keysCsv
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  await Promise.all(keys.map((k) => LocalStorage.removeItem(k)));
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

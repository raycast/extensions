import { LocalStorage } from "@raycast/api";
import { SavedShop } from "./types";

const RECENT_KEY = "pricescout:recent-shops";
const PINNED_KEY = "pricescout:pinned-shops";
const MAX_RECENT = 12;

async function readList(key: string): Promise<SavedShop[]> {
  try {
    const raw = await LocalStorage.getItem<string>(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedShop[]) : [];
  } catch {
    return [];
  }
}

async function writeList(key: string, items: SavedShop[]): Promise<void> {
  await LocalStorage.setItem(key, JSON.stringify(items));
}

export async function getRecentShops(): Promise<SavedShop[]> {
  return readList(RECENT_KEY);
}

export async function recordRecentShop(shop: Omit<SavedShop, "lastVisitedAt">): Promise<SavedShop[]> {
  const current = await readList(RECENT_KEY);
  const next: SavedShop[] = [
    { ...shop, lastVisitedAt: Date.now() },
    ...current.filter((item) => item.domain !== shop.domain),
  ].slice(0, MAX_RECENT);
  await writeList(RECENT_KEY, next);
  return next;
}

export async function removeRecentShop(domain: string): Promise<SavedShop[]> {
  const current = await readList(RECENT_KEY);
  const next = current.filter((item) => item.domain !== domain);
  await writeList(RECENT_KEY, next);
  return next;
}

export async function clearRecentShops(): Promise<void> {
  await LocalStorage.removeItem(RECENT_KEY);
}

export async function getPinnedShops(): Promise<SavedShop[]> {
  return readList(PINNED_KEY);
}

export async function togglePinnedShop(shop: Omit<SavedShop, "lastVisitedAt">): Promise<{
  pinned: boolean;
  items: SavedShop[];
}> {
  const current = await readList(PINNED_KEY);
  const exists = current.some((item) => item.domain === shop.domain);
  const next = exists
    ? current.filter((item) => item.domain !== shop.domain)
    : [{ ...shop, lastVisitedAt: Date.now() }, ...current];
  await writeList(PINNED_KEY, next);
  return { pinned: !exists, items: next };
}

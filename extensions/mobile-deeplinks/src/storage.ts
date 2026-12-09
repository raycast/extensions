import { LocalStorage } from "@raycast/api";
import {
  FavoriteDeeplink,
  HistoryDeeplink,
  SchemeBundleMap,
  deleteFavoriteFromList,
  normalizeSchemeKey,
  removeHistoryItem,
  upsertFavoriteList,
  upsertHistoryList,
} from "./storage-logic";

export type { FavoriteDeeplink, HistoryDeeplink, SchemeBundleMap };

export const FAVORITES_KEY = "mobile-deeplinks:favorites:v1";
export const HISTORY_KEY = "mobile-deeplinks:history:v1";
export const SCHEME_BUNDLE_KEY = "mobile-deeplinks:scheme-bundle-map:v1";

async function readJson<T>(key: string, fallback: T): Promise<T> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function loadFavorites(): Promise<FavoriteDeeplink[]> {
  const items = await readJson<FavoriteDeeplink[]>(FAVORITES_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function saveFavorite(input: {
  id?: string;
  label: string;
  url: string;
}): Promise<FavoriteDeeplink[]> {
  const current = await loadFavorites();
  const next = upsertFavoriteList(current, input);
  await LocalStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export async function deleteFavorite(id: string): Promise<FavoriteDeeplink[]> {
  const current = await loadFavorites();
  const next = deleteFavoriteFromList(current, id);
  await LocalStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  return next;
}

export async function loadHistory(): Promise<HistoryDeeplink[]> {
  const items = await readJson<HistoryDeeplink[]>(HISTORY_KEY, []);
  return Array.isArray(items) ? items : [];
}

export async function recordHistory(
  url: string,
  lastTarget?: string,
): Promise<HistoryDeeplink[]> {
  const current = await loadHistory();
  const next = upsertHistoryList(current, url, lastTarget);
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function removeHistoryEntry(
  url: string,
): Promise<HistoryDeeplink[]> {
  const current = await loadHistory();
  const next = removeHistoryItem(current, url);
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify(next));
  return next;
}

export async function clearHistory(): Promise<HistoryDeeplink[]> {
  await LocalStorage.setItem(HISTORY_KEY, JSON.stringify([]));
  return [];
}

export async function loadSchemeBundleMap(): Promise<SchemeBundleMap> {
  const map = await readJson<SchemeBundleMap>(SCHEME_BUNDLE_KEY, {});
  return map && typeof map === "object" && !Array.isArray(map) ? map : {};
}

export async function setSchemeBundleId(
  scheme: string,
  bundleId: string,
): Promise<SchemeBundleMap> {
  const key = normalizeSchemeKey(scheme);
  const current = await loadSchemeBundleMap();
  const next: SchemeBundleMap = { ...current, [key]: bundleId.trim() };
  await LocalStorage.setItem(SCHEME_BUNDLE_KEY, JSON.stringify(next));
  return next;
}

export async function clearSchemeBundleId(
  scheme: string,
): Promise<SchemeBundleMap> {
  const key = normalizeSchemeKey(scheme);
  const current = await loadSchemeBundleMap();
  const next = { ...current };
  delete next[key];
  await LocalStorage.setItem(SCHEME_BUNDLE_KEY, JSON.stringify(next));
  return next;
}

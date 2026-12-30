import { LocalStorage } from "@raycast/api";
import {
  collectContacts,
  collectRecents,
  favoritePrefix,
  Favorite,
  FavoriteRecord,
  normalizeAlias,
  normalizeTag,
  parseFavoriteValue,
  parseRecentStorageKey,
  Recent,
  RecentKind,
  recentPrefix,
  recentStorageKey,
  serializeFavoriteValue,
} from "./contacts-logic";

export type { Favorite, Recent, RecentKind };
export {
  aliasMaxLength,
  contactSearchHaystack,
  matchesContactQuery,
  normalizeAlias,
  normalizeTag,
  tagMaxLength,
} from "./contacts-logic";

async function readFavoriteRecord(username: string): Promise<FavoriteRecord | undefined> {
  const value = await LocalStorage.getItem(favoritePrefix + username);
  return parseFavoriteValue(value);
}

async function writeFavoriteRecord(username: string, record: FavoriteRecord): Promise<void> {
  await LocalStorage.setItem(favoritePrefix + username, serializeFavoriteValue(record));
}

export async function readContacts(): Promise<{
  favorites: Favorite[];
  recents: Recent[];
}> {
  const items = await LocalStorage.allItems();
  return collectContacts(items as Record<string, unknown>);
}

export async function addFavorite(username: string, options: { alias?: string; tag?: string } = {}): Promise<void> {
  const existing = await readFavoriteRecord(username);
  const alias = normalizeAlias(options.alias) ?? existing?.alias;
  const tag = normalizeTag(options.tag) ?? existing?.tag;

  await writeFavoriteRecord(username, {
    pinned: existing?.pinned ?? false,
    ...(alias ? { alias } : {}),
    ...(tag ? { tag } : {}),
  });
}

export async function updateFavorite(
  username: string,
  updates: { alias?: string; tag?: string; pinned?: boolean },
): Promise<void> {
  const existing = await readFavoriteRecord(username);
  if (!existing) throw new Error("This favorite was removed. Save it again before editing.");

  const next: FavoriteRecord = {
    pinned: updates.pinned ?? existing.pinned,
  };

  if (updates.alias !== undefined) {
    const alias = normalizeAlias(updates.alias);
    if (alias) next.alias = alias;
  } else if (existing.alias) {
    next.alias = existing.alias;
  }

  if (updates.tag !== undefined) {
    const tag = normalizeTag(updates.tag);
    if (tag) next.tag = tag;
  } else if (existing.tag) {
    next.tag = existing.tag;
  }

  await writeFavoriteRecord(username, next);
}

export async function setFavoritePinned(username: string, pinned: boolean): Promise<void> {
  await updateFavorite(username, { pinned });
}

export function removeFavorite(username: string): Promise<void> {
  return LocalStorage.removeItem(favoritePrefix + username);
}

async function removeRecentKeys(keys: string[]): Promise<void> {
  // Wait for every deletion before the UI reloads, including on partial failure.
  const results = await Promise.allSettled(keys.map((key) => LocalStorage.removeItem(key)));
  const failure = results.find((result) => result.status === "rejected");
  if (failure) throw failure.reason;
}

export async function recordRecent(kind: RecentKind, target: string): Promise<void> {
  // A concurrent command may still be pruning the previous launch of this chat.
  // Give each launch its own key so old snapshots can never delete a new visit.
  await LocalStorage.setItem(`${recentStorageKey(kind, target)}:${crypto.randomUUID()}`, Date.now());

  const { staleKeys } = collectRecents(await LocalStorage.allItems());
  await removeRecentKeys(staleKeys);
}

export async function clearRecents(): Promise<void> {
  const items = await LocalStorage.allItems();
  await removeRecentKeys(Object.keys(items).filter((key) => key.startsWith(recentPrefix)));
}

export async function removeRecent(kind: RecentKind, target: string): Promise<void> {
  const items = await LocalStorage.allItems();
  const keys = Object.keys(items).filter((key) => {
    const recent = parseRecentStorageKey(key);
    return recent?.kind === kind && recent.target === target;
  });
  await removeRecentKeys(keys);
}

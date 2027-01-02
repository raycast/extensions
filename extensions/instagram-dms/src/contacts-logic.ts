import { isValidThreadId, isValidUsername, normalizeUsername } from "./instagram";

export const favoritePrefix = "favorite:";
export const recentPrefix = "recent:";
export const recentLimit = 10;
export const aliasMaxLength = 40;
export const tagMaxLength = 24;

export type Favorite = {
  username: string;
  pinned: boolean;
  alias?: string;
  tag?: string;
};

export type RecentKind = "user" | "group";

export type Recent = {
  kind: RecentKind;
  target: string;
  openedAt: number;
};

export type FavoriteRecord = {
  pinned: boolean;
  alias?: string;
  tag?: string;
};

export function normalizeAlias(value: string | undefined): string | undefined {
  const alias = value?.trim().replace(/\s+/g, " ");
  if (!alias || alias.length > aliasMaxLength) return undefined;
  return alias;
}

export function normalizeTag(value: string | undefined): string | undefined {
  const tag = value?.trim().replace(/\s+/g, " ");
  if (!tag || tag.length > tagMaxLength) return undefined;
  return tag;
}

export function parseFavoriteValue(value: unknown): FavoriteRecord | undefined {
  if (typeof value === "boolean") {
    return { pinned: value };
  }

  if (typeof value !== "string") return undefined;

  try {
    const parsed = JSON.parse(value) as {
      pinned?: unknown;
      alias?: unknown;
      tag?: unknown;
    };
    if (typeof parsed?.pinned !== "boolean") return undefined;

    const alias = typeof parsed.alias === "string" ? normalizeAlias(parsed.alias) : undefined;
    const tag = typeof parsed.tag === "string" ? normalizeTag(parsed.tag) : undefined;

    return {
      pinned: parsed.pinned,
      ...(alias ? { alias } : {}),
      ...(tag ? { tag } : {}),
    };
  } catch {
    return undefined;
  }
}

export function serializeFavoriteValue(record: FavoriteRecord): string {
  const payload: FavoriteRecord = { pinned: record.pinned };
  const alias = normalizeAlias(record.alias);
  const tag = normalizeTag(record.tag);
  if (alias) payload.alias = alias;
  if (tag) payload.tag = tag;
  return JSON.stringify(payload);
}

export function recentStorageKey(kind: RecentKind, target: string): string {
  return `${recentPrefix}${kind}:${target}`;
}

export function parseRecentStorageKey(key: string): { kind: RecentKind; target: string } | undefined {
  if (!key.startsWith(recentPrefix)) return undefined;
  const rest = key.slice(recentPrefix.length);

  // Older typed keys have no per-launch suffix.
  const typed = /^(user|group):([^:]+)(?::[0-9a-f-]{36})?$/.exec(rest);
  if (typed) {
    const [, kind, target] = typed;
    if (kind === "user" && normalizeUsername(target) === target) return { kind, target };
    if (kind === "group" && isValidThreadId(target)) return { kind, target };
    return undefined;
  }

  // Legacy keys stored username only.
  if (normalizeUsername(rest) === rest && isValidUsername(rest)) {
    return { kind: "user", target: rest };
  }

  return undefined;
}

export function usernameFromStorageKey(key: string, prefix: string): string | undefined {
  if (!key.startsWith(prefix)) return undefined;
  const username = key.slice(prefix.length);
  if (!username || normalizeUsername(username) !== username) return undefined;
  if (!isValidUsername(username)) return undefined;
  return username;
}

export function sortFavorites(favorites: Favorite[]): Favorite[] {
  return [...favorites].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.username.localeCompare(b.username));
}

export function sortRecents<T extends Recent>(recents: T[]): T[] {
  return [...recents].sort(
    (a, b) => b.openedAt - a.openedAt || a.kind.localeCompare(b.kind) || a.target.localeCompare(b.target),
  );
}

export function collectRecents(
  items: Record<string, unknown>,
  limit = recentLimit,
): { recents: Recent[]; staleKeys: string[] } {
  const newest = new Map<string, Recent & { key: string }>();
  const staleKeys: string[] = [];

  for (const [key, openedAt] of Object.entries(items)) {
    if (typeof openedAt !== "number" || !Number.isFinite(openedAt)) continue;
    const recent = parseRecentStorageKey(key);
    if (!recent) continue;

    // Every command must keep the same key on a timestamp tie, regardless of
    // snapshot order. Longer keys are newer formats (launch > typed > legacy).
    const id = recentStorageKey(recent.kind, recent.target);
    const previous = newest.get(id);
    if (previous) {
      const preferPrevious = previous.key.length === key.length ? previous.key > key : previous.key.length > key.length;
      if (previous.openedAt > openedAt || (previous.openedAt === openedAt && preferPrevious)) {
        staleKeys.push(key);
        continue;
      }
      staleKeys.push(previous.key);
    }
    newest.set(id, { ...recent, openedAt, key });
  }

  const recents: Recent[] = [];
  for (const { key, ...recent } of sortRecents([...newest.values()])) {
    if (recents.length < limit) recents.push(recent);
    else staleKeys.push(key);
  }
  return { recents, staleKeys };
}

export function contactSearchHaystack(contact: { username: string; alias?: string; tag?: string }): string[] {
  const terms = [contact.username, `@${contact.username}`];
  if (contact.alias) terms.push(contact.alias);
  if (contact.tag) terms.push(contact.tag);
  return terms;
}

export function matchesContactQuery(
  contact: { username: string; alias?: string; tag?: string },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return contactSearchHaystack(contact).some((term) => term.toLowerCase().includes(needle));
}

export function collectContacts(items: Record<string, unknown>): {
  favorites: Favorite[];
  recents: Recent[];
} {
  const favorites: Favorite[] = [];

  for (const [key, value] of Object.entries(items)) {
    const favoriteUsername = usernameFromStorageKey(key, favoritePrefix);
    if (favoriteUsername) {
      const record = parseFavoriteValue(value);
      if (!record) continue;
      favorites.push({
        username: favoriteUsername,
        pinned: record.pinned,
        ...(record.alias ? { alias: record.alias } : {}),
        ...(record.tag ? { tag: record.tag } : {}),
      });
    }
  }

  return {
    favorites: sortFavorites(favorites),
    recents: collectRecents(items).recents,
  };
}

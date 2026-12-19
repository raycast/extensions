import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "../storage/versioned";

export interface TypeUsage {
  favorites: string[];
  recents: string[];
  /** Set with ⌘⇧D in New File; overrides the Default File Type preference. */
  defaultType?: string;
}

export const RECENTS_LIMIT = 5;
const ID_RE = /^[a-z0-9][a-z0-9_+-]{0,40}$/;

function cleanIds(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return [...new Set(value.filter((id): id is string => typeof id === "string" && ID_RE.test(id)))].slice(0, limit);
}

export const typeUsageSpec: VersionedSpec<TypeUsage> = {
  key: "type-usage",
  version: 1,
  fallback: () => ({ favorites: [], recents: [] }),
  validate: (data) => {
    if (!isRecord(data)) {
      return undefined;
    }
    return {
      favorites: cleanIds(data.favorites, 50),
      recents: cleanIds(data.recents, RECENTS_LIMIT),
      ...(typeof data.defaultType === "string" && ID_RE.test(data.defaultType)
        ? { defaultType: data.defaultType }
        : {}),
    };
  },
};

export function pushRecent(usage: TypeUsage, id: string): TypeUsage {
  return { ...usage, recents: [id, ...usage.recents.filter((r) => r !== id)].slice(0, RECENTS_LIMIT) };
}

export function toggleFavorite(usage: TypeUsage, id: string): TypeUsage {
  const favorites = usage.favorites.includes(id) ? usage.favorites.filter((f) => f !== id) : [...usage.favorites, id];
  return { ...usage, favorites };
}

export function createTypeUsageStore(storage: KeyValueStore) {
  return createVersionedStore(storage, typeUsageSpec);
}

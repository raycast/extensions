import { isAbsolute } from "node:path";
import { isRecord, type KeyValueStore, createVersionedStore, type VersionedSpec } from "./storage/versioned";

export interface FavoriteFolder {
  path: string;
  /** Optional display name. */
  name?: string;
}

export interface Destinations {
  favorites: FavoriteFolder[];
  recents: string[];
}

export const RECENT_DESTINATIONS = 10;

export const destinationsSpec: VersionedSpec<Destinations> = {
  key: "destinations",
  version: 1,
  fallback: () => ({ favorites: [], recents: [] }),
  validate: (data) => {
    if (!isRecord(data)) {
      return undefined;
    }
    const favorites = Array.isArray(data.favorites)
      ? data.favorites
          .filter((f): f is Record<string, unknown> => isRecord(f) && typeof f.path === "string" && isAbsolute(f.path))
          .map((f) => ({
            path: f.path as string,
            ...(typeof f.name === "string" && f.name.trim() ? { name: f.name.trim() } : {}),
          }))
      : [];
    const recents = Array.isArray(data.recents)
      ? data.recents.filter((r): r is string => typeof r === "string" && isAbsolute(r)).slice(0, RECENT_DESTINATIONS)
      : [];
    return { favorites: dedupe(favorites), recents: [...new Set(recents)] };
  },
};

function dedupe(favorites: FavoriteFolder[]): FavoriteFolder[] {
  const seen = new Set<string>();
  return favorites.filter((f) => (seen.has(f.path) ? false : (seen.add(f.path), true)));
}

export function pushRecentDestination(d: Destinations, path: string): Destinations {
  return { ...d, recents: [path, ...d.recents.filter((r) => r !== path)].slice(0, RECENT_DESTINATIONS) };
}

export function addFavorite(d: Destinations, folder: FavoriteFolder): Destinations {
  return { ...d, favorites: dedupe([...d.favorites, folder]) };
}

export function removeFavorite(d: Destinations, path: string): Destinations {
  return { ...d, favorites: d.favorites.filter((f) => f.path !== path) };
}

export function moveFavorite(d: Destinations, path: string, delta: -1 | 1): Destinations {
  const i = d.favorites.findIndex((f) => f.path === path);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= d.favorites.length) {
    return d;
  }
  const favorites = [...d.favorites];
  [favorites[i], favorites[j]] = [favorites[j], favorites[i]];
  return { ...d, favorites };
}

export function createDestinationsStore(storage: KeyValueStore) {
  return createVersionedStore(storage, destinationsSpec);
}

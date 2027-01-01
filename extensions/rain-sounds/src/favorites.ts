import { environment } from "@raycast/api";
import fs from "node:fs";
import path from "node:path";
import { findSound, FIRE_SOUND_ID, RAIN_SOUND_ID } from "./sounds";

const favoritesFile = path.join(environment.supportPath, "favorites.json");

function isBuiltIn(id: string): boolean {
  return id === RAIN_SOUND_ID || id === FIRE_SOUND_ID;
}

export function getFavorites(): string[] {
  try {
    const raw = JSON.parse(fs.readFileSync(favoritesFile, "utf8"));
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of raw) {
      if (typeof item === "string" && !isBuiltIn(item) && !seen.has(item) && findSound(item)) {
        seen.add(item);
        result.push(item);
      }
    }
    return result;
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]) {
  fs.mkdirSync(environment.supportPath, { recursive: true });
  const tmp = `${favoritesFile}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ids));
  fs.renameSync(tmp, favoritesFile);
}

export function toggleFavorite(id: string): { favorited: boolean; favorites: string[] } {
  if (isBuiltIn(id)) {
    return { favorited: true, favorites: getFavorites() };
  }
  const current = getFavorites();
  const exists = current.includes(id);
  const next = exists ? current.filter((item) => item !== id) : [...current, id];
  saveFavorites(next);
  return { favorited: !exists, favorites: next };
}

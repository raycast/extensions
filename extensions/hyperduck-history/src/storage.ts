import { LocalStorage } from "@raycast/api";
import { HyperduckLink } from "./hyperduck";

/** Links copied from Hyperduck's history, kept after Hyperduck drops them. */
export const ARCHIVE_KEY = "archive";
/** Ids the user removed from the list while Hyperduck still lists them. */
export const HIDDEN_KEY = "hidden";

async function readJsonArray(key: string): Promise<unknown[]> {
  const raw = await LocalStorage.getItem<string>(key);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export async function loadArchive(): Promise<HyperduckLink[]> {
  return (await readJsonArray(ARCHIVE_KEY))
    .map((item) => {
      const link = item as Partial<HyperduckLink>;
      return typeof link.id === "string" && typeof link.url === "string" && typeof link.date === "number"
        ? { id: link.id, url: link.url, date: link.date }
        : undefined;
    })
    .filter((link): link is HyperduckLink => link !== undefined);
}

export async function loadHidden(): Promise<string[]> {
  return (await readJsonArray(HIDDEN_KEY)).filter((id): id is string => typeof id === "string");
}

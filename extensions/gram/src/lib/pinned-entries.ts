import { Entry } from "./entry";

/**
 * This file contains pure functions without Raycast dependencies for testability.
 */
export const PINNED_ENTRIES_CACHE_KEY = "pinnedEntries";

/**
 * Current format - uses `paths` array
 */
export interface PinnedEntry extends Entry {
  id: number;
  uri: string;
  paths: string[];
  title: string;
  subtitle: string;
  type: "local" | "remote";
  order: number;
  isOpen?: boolean;
}

export type PinnedEntries = Record<string, PinnedEntry>;

/**
 * Check whether an entry carries legacy WSL metadata from an older cached format.
 */
export function hasLegacyWslMetadata(entry: Entry | PinnedEntry): boolean {
  return "wsl" in entry && Boolean((entry as { wsl?: unknown }).wsl);
}

/**
 * Convert an ordered list of entries into a pinned-entries map indexed by URI.
 */
export function entriesToPinnedMap(entries: Entry[]): PinnedEntries {
  return entries
    .filter((entry) => !hasLegacyWslMetadata(entry))
    .reduce<PinnedEntries>((acc, item, i) => {
      return {
        [item.uri]: {
          ...(item as PinnedEntry),
          order: i,
        },
        ...acc,
      };
    }, {});
}

/**
 * Return pinned entries in display order, dropping legacy WSL pins.
 */
export function pinnedMapToOrderedEntries(pinnedEntries: PinnedEntries): PinnedEntry[] {
  return Object.values(pinnedEntries)
    .filter((entry) => !hasLegacyWslMetadata(entry))
    .sort((a, b) => a.order - b.order);
}

/**
 * Remove legacy WSL pins and normalize remaining entry ordering.
 */
export function sanitizePinnedEntries(pinnedEntries: PinnedEntries): PinnedEntries {
  return entriesToPinnedMap(pinnedMapToOrderedEntries(pinnedEntries));
}

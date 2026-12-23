import { LocalStorage } from "@raycast/api";

import type { Entry } from "../keepassxc/xml-entries-parser";
import { readJson } from "./local-storage";

/**
 * Gets the `LocalStorage` key of the pinned entry IDs of a database
 *
 * @param path - The path of the database
 * @returns The key
 */
const pinnedEntriesKey = (path: string): string => `pinnedEntries_${path}`;

/**
 * Loads the pinned entry IDs of a database from `LocalStorage`
 *
 * @param path - The path of the database
 * @returns The pinned entry IDs, empty if none are stored or they can't be read
 */
const loadPinnedIdsCache = async (path: string): Promise<Set<string>> =>
  new Set(await readJson<string[]>(pinnedEntriesKey(path), []));

/**
 * Saves the pinned entry IDs of a database to `LocalStorage`
 *
 * @param path - The path of the database
 * @param pinnedIds - The pinned entry IDs
 */
const savePinnedIds = async (path: string, pinnedIds: Set<string>): Promise<void> => {
  await LocalStorage.setItem(pinnedEntriesKey(path), JSON.stringify([...pinnedIds]));
};

/**
 * Gets the ID the previous versions pinned an entry by, only read to migrate it to its UUID
 *
 * @param entry - The entry
 * @returns The ID (`folder|title|username`)
 */
const legacyEntryId = (entry: Entry): string => `${entry.group}|${entry.title}|${entry.username}`;

/**
 * Removes the pinned entries that no longer exist in the database, and migrates
 * the IDs of the previous versions to the UUIDs of their entries
 *
 * @param path - The path of the database
 * @param entries - The entries of the database
 * @param pinnedIds - The pinned entry IDs
 * @returns The UUIDs of the pinned entries that still exist
 */
const cleanPinnedIds = async (path: string, entries: Entry[], pinnedIds: Set<string>): Promise<Set<string>> => {
  // the UUID of each entry, by its UUID and by its previous ID
  const uuids = new Map(
    entries.flatMap((entry) => [
      [entry.uuid, entry.uuid],
      [legacyEntryId(entry), entry.uuid],
    ]),
  );
  const cleanedPinnedIds = new Set([...pinnedIds].flatMap((id) => uuids.get(id) ?? []));

  // only save if an ID was removed or migrated
  if (cleanedPinnedIds.size !== pinnedIds.size || [...cleanedPinnedIds].some((id) => !pinnedIds.has(id))) {
    await savePinnedIds(path, cleanedPinnedIds);
  }

  return cleanedPinnedIds;
};

export { cleanPinnedIds, loadPinnedIdsCache, pinnedEntriesKey, savePinnedIds };

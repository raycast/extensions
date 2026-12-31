import { LocalStorage } from "@raycast/api";

import { exportXml } from "../keepassxc/cli";
import { type Entry, parseXmlEntries } from "../keepassxc/xml-entries-parser";
import { readJson, showStorageError } from "./local-storage";
import { cleanPinnedIds, loadPinnedIdsCache, pinnedEntriesKey } from "./pin-loader";

/** A database added by the user. Its key file is stored with it, so only the password is asked to unlock it */
interface Database {
  name: string;
  path: string;
  keyFile: string;
  hasPassword: boolean;
}

/** `LocalStorage` key of the databases */
const DATABASES_KEY = "databases";

/** `LocalStorage` key of the cached passwords, by database path */
const PASSWORDS_KEY = "passwords";

/**
 * Gets the `LocalStorage` key of the cached entries of a database
 *
 * @param path - The path of the database
 * @returns The key
 */
const entriesKey = (path: string): string => `entries_${path}`;

/**
 * Loads the cached passwords from `LocalStorage`
 *
 * @returns The cached passwords, by database path
 */
const loadPasswords = (): Promise<Record<string, string>> => readJson(PASSWORDS_KEY, {});

/** The last change of the cached passwords: the next one waits for it, as each one rewrites them all */
let passwordsChange: Promise<unknown> = Promise.resolve();

/**
 * Changes the cached passwords once the previous change is written, so that
 * changes made at the same time don't overwrite each other
 *
 * @param change - A function returning the new passwords from the cached ones
 */
const changePasswords = (change: (cached: Record<string, string>) => Record<string, string>): Promise<void> => {
  const written = passwordsChange
    .then(loadPasswords)
    .then((cached) => LocalStorage.setItem(PASSWORDS_KEY, JSON.stringify(change(cached))));
  // a failed change doesn't stop the next ones
  passwordsChange = written.catch(() => undefined);
  return written;
};

/**
 * Caches the given passwords, keeping the other cached ones
 *
 * @param passwords - The passwords to cache, by database path
 */
const cachePasswords = (passwords: Record<string, string>): Promise<void> =>
  changePasswords((cached) => ({ ...cached, ...passwords }));

/**
 * Removes the cached password of a database
 *
 * @param path - The path of the database
 */
const deletePassword = (path: string): Promise<void> =>
  changePasswords((cached) => {
    delete cached[path];
    return cached;
  });

/**
 * Removes every cached password, which locks every database with a password
 */
const deletePasswords = (): Promise<void> => LocalStorage.removeItem(PASSWORDS_KEY);

/**
 * Removes everything cached for a database: its password, its entries and its pinned entries
 *
 * @param path - The path of the database
 */
const deleteDatabaseCache = (path: string): Promise<void> =>
  Promise.all([
    deletePassword(path),
    LocalStorage.removeItem(entriesKey(path)),
    LocalStorage.removeItem(pinnedEntriesKey(path)),
  ]).then(() => undefined);

/**
 * Removes the cache of the versions handling a single database, as it held its password
 */
const deleteLegacyCache = (): void => {
  for (const key of ["databasePassword", "keyFile", "entries"]) LocalStorage.removeItem(key).catch(showStorageError);
};

/**
 * Loads the cached entries of a database from `LocalStorage`
 *
 * @param path - The path of the database
 * @returns The cached entries, or an empty array if they aren't cached, can't be read,
 * or are in the format of the previous versions (arrays)
 */
const loadEntriesCache = (path: string): Promise<Entry[]> =>
  readJson<Entry[]>(entriesKey(path), []).then((entries) => (Array.isArray(entries[0]) ? [] : entries));

/**
 * Refreshes the cache of the entries of a database
 *
 * The database is exported with the KeePassXC CLI, and the export is
 * parsed into a sorted array of entries, which is cached
 *
 * @param database - The database to export
 * @param password - The password of the database
 * @returns The parsed entries
 */
const refreshEntriesCache = (database: Database, password: string): Promise<Entry[]> =>
  exportXml(database, password).then(
    (xml) => {
      const entries = parseXmlEntries(xml);
      LocalStorage.setItem(entriesKey(database.path), JSON.stringify(entries)).catch(showStorageError);
      return entries;
    },
    (e) => {
      // the cached entries can't be trusted anymore
      LocalStorage.removeItem(entriesKey(database.path)).catch(showStorageError);
      throw e;
    },
  );

/**
 * Loads the entries and the pinned entry IDs of a database from the cache, then
 * refreshes them with the CLI, removing the pins of the deleted entries
 *
 * A cache that can't be read is reported, without stopping the refresh. The pins are read
 * again after the refresh, so that those changed meanwhile are kept
 *
 * @param database - The database to load
 * @param password - The password of the database
 * @param onEntries - A function called with the entries, cached then refreshed
 * @param onPinnedIds - A function called with the pinned entry IDs, cached then cleaned
 * @returns Rejects with the CLI error if the database can't be read
 */
const loadDatabase = async (
  database: Database,
  password: string,
  onEntries: (entries: Entry[]) => void,
  onPinnedIds: (pinnedIds: Set<string>) => void,
): Promise<void> => {
  try {
    onPinnedIds(await loadPinnedIdsCache(database.path));
    onEntries(await loadEntriesCache(database.path));
  } catch (error) {
    showStorageError(error);
  }
  const entries = await refreshEntriesCache(database, password);
  onEntries(entries);
  try {
    onPinnedIds(await cleanPinnedIds(database.path, entries, await loadPinnedIdsCache(database.path)));
  } catch (error) {
    showStorageError(error);
  }
};

export type { Database };
export {
  cachePasswords,
  DATABASES_KEY,
  deleteDatabaseCache,
  deleteLegacyCache,
  deletePassword,
  deletePasswords,
  loadDatabase,
  loadEntriesCache,
  loadPasswords,
  refreshEntriesCache,
};

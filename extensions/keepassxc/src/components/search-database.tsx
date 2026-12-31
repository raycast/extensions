import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";

import { getGroups } from "../entries/entry-listing";
import { type Filter, filterEntries } from "../entries/search-query";
import { showToastKeepassxcCliErrors } from "../keepassxc/cli-errors";
import { compareEntries, type Entry as KeePassEntry } from "../keepassxc/xml-entries-parser";
import { type Database, loadDatabase } from "../storage/database-cache";
import { showStorageError } from "../storage/local-storage";
import { savePinnedIds } from "../storage/pin-loader";
import { CreateEntryForm } from "./create-entry-form";
import { Entry } from "./entry";
import { GroupFilterDropdown } from "./group-filter-dropdown";
import { UNLOCK_DATABASE_SHORTCUT } from "./unlock-database";

/** An entry with the path of its database, as the entries of every database are listed together */
type SearchEntry = KeePassEntry & { databasePath: string };

/** The shortcut of the "Unlock Database(s)" action, as written in the search bar and the empty view */
const UNLOCK_SHORTCUT = process.platform === "win32" ? "Ctrl+L" : "⌘L";

interface SearchDatabaseProps {
  /** The databases whose entries are searched */
  unlockedDatabases: Database[];
  /** The databases to unlock */
  lockedDatabases: Database[];
  /** The passwords of the unlocked databases, by path */
  passwords: Record<string, string>;
  /** A function showing the unlock form of the locked databases */
  onShowUnlockForm: () => void;
  /** A function locking a database, with the error that prevented reading it */
  onLock: (path: string, error: Error) => void;
}

/**
 * Searchable list of the entries of the unlocked databases
 *
 * Loads the entries of each unlocked database from the cache, then refreshes them, and
 * lists the entries of all of them together, with an action unlocking the locked databases.
 * Each entry has actions pasting or copying its fields, and opening its URL. If a database
 * can't be read, it is locked and its error is shown
 */
function SearchDatabase({
  unlockedDatabases,
  lockedDatabases,
  passwords,
  onShowUnlockForm,
  onLock,
}: SearchDatabaseProps) {
  const [entriesByPath, setEntriesByPath] = useState<Record<string, KeePassEntry[]>>({});
  // the number of databases loading: every unlocked one at first
  const [loadingCount, setLoadingCount] = useState(unlockedDatabases.length);
  const [filter, setFilter] = useState<Filter>({ path: "", group: "" });
  const [pinnedIds, setPinnedIds] = useState<Record<string, Set<string>>>({});
  const [searchText, setSearchText] = useState<string>("");

  const setPinned = (path: string, ids: Set<string>) => setPinnedIds((current) => ({ ...current, [path]: ids }));

  /**
   * Loads the entries of a database from the cache, and refreshes them. If the
   * database can't be read, it is locked
   *
   * @param database - The database to load, counted in `loadingCount` by the caller
   */
  const loadEntries = (database: Database) => {
    const { path } = database;
    loadDatabase(
      database,
      passwords[path] ?? "",
      (entries) => setEntriesByPath((current) => ({ ...current, [path]: entries })),
      (pinnedIds) => setPinned(path, pinnedIds),
    )
      .catch((error) => {
        setEntriesByPath((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== path)));
        onLock(path, error);
        showToastKeepassxcCliErrors(error, database.name);
      })
      .finally(() => setLoadingCount((count) => count - 1));
  };

  // reloads a database once an entry is created in it
  const reloadEntries = (database: Database) => {
    setLoadingCount((count) => count + 1);
    loadEntries(database);
  };

  const loadUnlockedDatabases = useEffectEvent(() => unlockedDatabases.forEach(loadEntries));

  // runs once: Search remounts this component (with its `key`) when a database is unlocked or locked
  useEffect(() => {
    loadUnlockedDatabases();
  }, []);

  // the entries of all the databases, with the path of their database
  const entries = useMemo(
    () =>
      Object.entries(entriesByPath)
        .flatMap(([path, entries]) => entries.map((entry) => ({ ...entry, databasePath: path })))
        .sort(compareEntries),
    [entriesByPath],
  );
  const databaseGroups = useMemo(
    () => unlockedDatabases.map(({ name, path }) => ({ name, path, groupPaths: getGroups(entriesByPath[path] ?? []) })),
    [unlockedDatabases, entriesByPath],
  );
  const filteredEntries = useMemo(() => filterEntries(entries, filter, searchText), [entries, filter, searchText]);

  const isPinned = (entry: SearchEntry) => pinnedIds[entry.databasePath]?.has(entry.uuid) ?? false;
  const togglePin = (entry: SearchEntry) => {
    const path = entry.databasePath;
    const newPinnedIds = new Set(pinnedIds[path]);
    if (!newPinnedIds.delete(entry.uuid)) newPinnedIds.add(entry.uuid);
    setPinned(path, newPinnedIds);
    savePinnedIds(path, newPinnedIds).catch(showStorageError);
  };

  const createAction = (
    <Action.Push
      title="Create Entry"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={
        <CreateEntryForm
          databases={unlockedDatabases}
          passwords={passwords}
          defaultGroup={filter}
          defaultTitle={searchText}
          onCreate={reloadEntries}
        />
      }
    />
  );

  const unlockAction =
    lockedDatabases.length > 0 ? (
      <Action
        title={lockedDatabases.length > 1 ? "Unlock Databases" : "Unlock Database"}
        icon={Icon.LockUnlocked}
        shortcut={UNLOCK_DATABASE_SHORTCUT}
        onAction={onShowUnlockForm}
      />
    ) : undefined;

  // the database of an entry is only shown if there are several databases
  const databaseNames = new Map(unlockedDatabases.map(({ path, name }) => [path, name]));
  const hasSeveralDatabases = unlockedDatabases.length + lockedDatabases.length > 1;
  const renderEntry = (entry: SearchEntry) => (
    <Entry
      key={`${entry.databasePath}|${entry.uuid}`}
      entry={entry}
      databaseName={hasSeveralDatabases ? databaseNames.get(entry.databasePath) : undefined}
      isPinned={isPinned(entry)}
      onTogglePin={() => togglePin(entry)}
      listActions={
        <>
          {createAction}
          {unlockAction}
        </>
      }
    />
  );

  const pinnedEntries = filteredEntries.filter(isPinned);
  const unpinnedEntries = filteredEntries.filter((entry) => !isPinned(entry));

  return (
    <List
      isLoading={loadingCount > 0}
      searchBarPlaceholder={
        lockedDatabases.length > 0
          ? `Search · ${lockedDatabases.length} ${lockedDatabases.length > 1 ? "databases" : "database"} locked (${UNLOCK_SHORTCUT})`
          : "Search..."
      }
      searchBarAccessory={
        unlockedDatabases.length > 1 || databaseGroups.some(({ groupPaths }) => groupPaths.length > 0) ? (
          <GroupFilterDropdown databases={databaseGroups} onFilterChange={setFilter} />
        ) : undefined
      }
      filtering={false}
      onSearchTextChange={setSearchText}
      throttle={true}
    >
      {pinnedEntries.length > 0 && <List.Section title="Favorites">{pinnedEntries.map(renderEntry)}</List.Section>}
      {unpinnedEntries.length > 0 && (
        <List.Section title={pinnedEntries.length > 0 ? "Other Entries" : undefined}>
          {unpinnedEntries.map(renderEntry)}
        </List.Section>
      )}
      {searchText !== "" && unlockAction ? (
        <List.EmptyView
          title="No Entries Found"
          description={`Not found? ${lockedDatabases.length > 1 ? "Some databases are" : "A database is"} locked (${UNLOCK_SHORTCUT})`}
          actions={
            <ActionPanel>
              {unlockAction}
              {createAction}
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          title="No Entries Found"
          description={entries.length === 0 ? "Your database seems empty" : "Try adjusting your search"}
          actions={<ActionPanel>{createAction}</ActionPanel>}
        />
      )}
    </List>
  );
}

export { SearchDatabase };

import { Alert, Icon, Toast, confirmAlert, showToast } from "@raycast/api";
import { useSQL } from "@raycast/utils";
import { homedir } from "os";
import { EntryLike, RecentEntries } from "./types";
import fs from "fs";
import { isSameEntry } from "./utils";
import { execFilePromise } from "./utils/exec";

export type RemoveMethods = {
  removeEntry: (entry: EntryLike) => Promise<void>;
  removeAllEntries: () => Promise<void>;
};

// Kiro (VS Code fork) currently persists recent workspaces under `recently.opened`,
// while older builds used `history.recentlyOpenedPathsList`. Prefer the newer key.
const recentEntriesStorageKeys = ["recently.opened", "history.recentlyOpenedPathsList"] as const;
const recentEntriesQuery = `
  SELECT
    key,
    json_extract(value, '$.entries') as entries
  FROM ItemTable
  WHERE key IN (${recentEntriesStorageKeys.map((key) => `'${key}'`).join(", ")})
  ORDER BY CASE key
    WHEN 'recently.opened' THEN 0
    WHEN 'history.recentlyOpenedPathsList' THEN 1
    ELSE 2
  END
  LIMIT 1
`;

type RecentEntriesRow = RecentEntries & {
  key: (typeof recentEntriesStorageKeys)[number];
};

function isRecentEntriesStorageKey(key: string): key is (typeof recentEntriesStorageKeys)[number] {
  return (recentEntriesStorageKeys as readonly string[]).includes(key);
}

export function useRecentEntries() {
  const path = getPath();

  if (!fs.existsSync(path)) {
    return {
      data: [],
      isLoading: false,
      error: true,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      removeEntry: (entry: EntryLike) => Promise.resolve(),
      removeAllEntries: () => Promise.resolve(),
    };
  }

  const { data, isLoading, revalidate } = useSQL<RecentEntriesRow>(path, recentEntriesQuery);

  const storageKey = data && data.length ? data[0].key : recentEntriesStorageKeys[0];
  const entries = data && data.length ? data[0].entries : undefined;
  const parsedEntries = entries ? (JSON.parse(entries) as EntryLike[]) : undefined;

  async function removeEntry(entry: EntryLike) {
    if (!parsedEntries) {
      await showToast(Toast.Style.Failure, "No recent entries found");
      return;
    }

    try {
      await saveEntries(
        parsedEntries.filter((currentEntry) => !isSameEntry(currentEntry, entry)),
        storageKey,
      );
      await revalidate();
      showToast(Toast.Style.Success, "Entry removed", `Restart Kiro to sync the list in Kiro (optional)`);
    } catch (error) {
      showToast(Toast.Style.Failure, "Failed to remove entry");
    }
  }

  async function removeAllEntries() {
    try {
      if (
        await confirmAlert({
          icon: Icon.Trash,
          title: "Remove all recent entries?",
          message: "This cannot be undone.",
          dismissAction: {
            title: "Cancel",
            style: Alert.ActionStyle.Cancel,
          },
          primaryAction: {
            title: "Remove",
            style: Alert.ActionStyle.Destructive,
          },
        })
      ) {
        await saveEntries([], storageKey);
        await revalidate();
        showToast(Toast.Style.Success, "All entries removed", `Restart Kiro to sync the list in Kiro (optional)`);
      }
    } catch (error) {
      showToast(Toast.Style.Failure, "Failed to remove entries");
    }
  }

  return { data: parsedEntries, isLoading, removeEntry, removeAllEntries };
}

function getPath() {
  return `${homedir()}/Library/Application Support/Kiro/User/globalStorage/state.vscdb`;
}

async function saveEntries(entries: EntryLike[], storageKey: string) {
  if (!isRecentEntriesStorageKey(storageKey)) {
    throw new Error(`Unsupported recent-entries storage key: ${storageKey}`);
  }

  const data = JSON.stringify({ entries });
  const query = `UPDATE ItemTable SET value = ? WHERE key = '${storageKey}'`;
  await execFilePromise("sqlite3", [getPath(), query, data]);
}

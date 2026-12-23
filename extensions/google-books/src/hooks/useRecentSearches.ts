import { LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback } from "react";
import { addRecent, RecentSearch } from "../utils/recents";
import { showError } from "../utils/toast";

const STORAGE_KEY = "recent-searches";

async function readRecents(): Promise<RecentSearch[]> {
  const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
  try {
    const parsed: unknown = JSON.parse(stored ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((r) => typeof r?.query === "string") : [];
  } catch {
    return [];
  }
}

/** Each change starts from what is stored now, because a pushed search view may have changed it. */
async function updateRecents(change: (recents: RecentSearch[]) => RecentSearch[]) {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(change(await readRecents())));
}

export function useRecentSearches(isVisible: boolean) {
  const { data, isLoading, revalidate } = usePromise(readRecents, [], {
    execute: isVisible,
    onError: (error) => showError(error, "Couldn't Load Recent Searches"),
  });

  const add = useCallback(async (query: string) => {
    try {
      await updateRecents((recents) => addRecent(recents, query));
    } catch (error) {
      await showError(error, "Couldn't Save Recent Search");
    }
  }, []);

  const remove = async (query: string) => {
    try {
      await updateRecents((recents) => recents.filter((r) => r.query !== query));
      revalidate();
    } catch (error) {
      await showError(error, "Couldn't Remove Recent Search");
    }
  };

  const clear = async () => {
    try {
      await LocalStorage.removeItem(STORAGE_KEY);
      revalidate();
    } catch (error) {
      await showError(error, "Couldn't Clear Recent Searches");
    }
  };

  return { recents: isVisible ? (data ?? []) : [], isLoading: isLoading && !data, add, remove, clear };
}

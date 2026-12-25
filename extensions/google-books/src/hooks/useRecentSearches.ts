import { LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef } from "react";
import { addRecent, isShortened, RecentSearch } from "../utils/recents";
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

export function useRecentSearches(isSearchBoxEmpty: boolean) {
  const { data, isLoading, revalidate } = usePromise(readRecents, [], {
    execute: isSearchBoxEmpty,
    onError: (error) => showError(error, "Couldn't Load Recent Searches"),
  });

  // An empty search box ends the typing session.
  const savedThisTypingSession = useRef<string>(undefined);
  const isBoxEmptyNow = useRef(isSearchBoxEmpty);
  isBoxEmptyNow.current = isSearchBoxEmpty;
  useEffect(() => {
    if (isSearchBoxEmpty) savedThisTypingSession.current = undefined;
  }, [isSearchBoxEmpty]);

  const add = useCallback(async (query: string) => {
    const previous = savedThisTypingSession.current;
    // A response can land after the box is cleared. It's saved, but belongs to no typing session.
    if (!isBoxEmptyNow.current && (!previous || !isShortened(query, previous))) savedThisTypingSession.current = query;
    try {
      await updateRecents((recents) => addRecent(recents, query, previous));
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

  return { recents: isSearchBoxEmpty ? (data ?? []) : [], isLoading: isLoading && !data, add, remove, clear };
}

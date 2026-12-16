import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { readDock } from "./dock";
import { DockItem, normalize } from "./items";

const STORAGE_KEY = "lists-v2";
/** The format before favorites had their own order: one list, with a `favorite` flag on the apps. */
const LEGACY_STORAGE_KEY = "items-v1";

/**
 * The two lists the command shows. They are arranged independently: each has its own order and its own
 * separators. An app in `favorites` is the same app (same id) as its entry in `all`.
 */
export type Lists = { all: DockItem[]; favorites: DockItem[] };

const EMPTY: Lists = { all: [], favorites: [] };

/** Drops dangling separators, and favorites whose app is no longer in the full list. */
function tidy(lists: Lists): Lists {
  const all = normalize(lists.all);
  const ids = new Set(all.map((item) => item.id));
  return { all, favorites: normalize(lists.favorites.filter((item) => item.type === "separator" || ids.has(item.id))) };
}

function parse(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

async function loadSaved(): Promise<Lists | undefined> {
  const saved = parse(await LocalStorage.getItem<string>(STORAGE_KEY)) as Partial<Lists> | undefined;
  if (saved && Array.isArray(saved.all) && Array.isArray(saved.favorites)) {
    return { all: saved.all, favorites: saved.favorites };
  }

  const legacy = parse(await LocalStorage.getItem<string>(LEGACY_STORAGE_KEY));
  if (!Array.isArray(legacy)) return undefined;
  // The favorites start out looking as they did: in the order of the full list, with its separators.
  const items = legacy as (DockItem & { favorite?: boolean })[];
  const strip = (item: DockItem & { favorite?: boolean }): DockItem => {
    const copy = { ...item };
    delete copy.favorite;
    return copy;
  };
  return tidy({
    all: items.map(strip),
    favorites: items.filter((item) => item.type === "separator" || item.favorite).map(strip),
  });
}

/** The saved lists. The full list is seeded from the macOS Dock the first time the command runs. */
export function useDockItems() {
  const [lists, setLists] = useState<Lists>(EMPTY);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error>();
  /** The lists as they will be once every pending save has gone through; the next change builds on them. */
  const current = useRef<Lists>(EMPTY);
  /** The lists as they are in storage, and on screen. */
  const saved = useRef<Lists>(EMPTY);
  const saving = useRef<Promise<unknown>>(Promise.resolve());

  /**
   * Saves the lists, and only then shows them. Resolves to false when saving failed: the lists on screen are
   * then still the saved ones, and the failure has been shown.
   */
  const replace = useCallback((next: Lists): Promise<boolean> => {
    const tidied = tidy(next);
    current.current = tidied;
    // One save at a time and in order, so that quick changes in a row build on each other.
    const result = saving.current.then(async () => {
      try {
        await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(tidied));
        saved.current = tidied;
        setLists(tidied);
        return true;
      } catch (error) {
        if (current.current === tidied) current.current = saved.current;
        await showFailureToast(error, { title: "Could not save the list" });
        return false;
      }
    });
    saving.current = result;
    return result;
  }, []);

  // Reads the latest lists from a ref so that actions fired from pushed views never work on stale state.
  const update = useCallback((change: (lists: Lists) => Lists) => replace(change(current.current)), [replace]);

  /** The lists including changes that are still being saved: what to go back to when undoing the next change. */
  const snapshot = useCallback(() => current.current, []);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(undefined);
    try {
      const stored = await loadSaved();
      if (stored) {
        const tidied = tidy(stored);
        current.current = tidied;
        saved.current = tidied;
        setLists(tidied);
      } else {
        // First run: the Dock is the starting point. If saving fails it is read again next time.
        await replace({ all: await readDock(), favorites: [] });
      }
    } catch (error) {
      setError(error instanceof Error ? error : new Error(String(error)));
      await showFailureToast(error, { title: "Could not read the Dock" });
    } finally {
      setIsLoading(false);
    }
  }, [replace]);

  useEffect(() => {
    void load();
  }, [load]);

  return { lists, isLoading, error, reload: load, update, replace, snapshot };
}

import { LocalStorage, Toast, showToast } from "@raycast/api";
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
  const current = useRef<Lists>(EMPTY);

  const replace = useCallback((next: Lists) => {
    const tidied = tidy(next);
    current.current = tidied;
    setLists(tidied);
    void LocalStorage.setItem(STORAGE_KEY, JSON.stringify(tidied));
  }, []);

  // Reads the latest lists from a ref so that actions fired from pushed views never work on stale state.
  const update = useCallback((change: (lists: Lists) => Lists) => replace(change(current.current)), [replace]);

  useEffect(() => {
    (async () => {
      try {
        replace((await loadSaved()) ?? { all: await readDock(), favorites: [] });
      } catch (error) {
        await showToast({ style: Toast.Style.Failure, title: "Could not read the Dock", message: String(error) });
      } finally {
        setIsLoading(false);
      }
    })();
  }, [replace]);

  return { lists, isLoading, update, replace };
}

import { LocalStorage } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import type { EntryViewMode } from "$lib/components/entry";
import { getExtensionPreferences } from "$lib/preferences";

const STORAGE_KEY = "voyager-browse-view";

/** Persists the view mode in Raycast storage so it survives reopening the command. */
export function useStoredViewMode(): [EntryViewMode, (view: EntryViewMode) => void] {
  const [viewMode, setViewMode] = useState<EntryViewMode>(() => getExtensionPreferences().viewMode);
  const selectedMode = useRef(false);
  useEffect(() => {
    let mounted = true;
    void LocalStorage.getItem<string>(STORAGE_KEY).then((value) => {
      if (mounted && !selectedMode.current && (value === "list" || value === "grid")) setViewMode(value);
    });
    return () => {
      mounted = false;
    };
  }, []);
  const update = (view: EntryViewMode) => {
    selectedMode.current = true;
    setViewMode(view);
    void LocalStorage.setItem(STORAGE_KEY, view);
  };
  return [viewMode, update];
}

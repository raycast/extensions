import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useSyncExternalStore } from "react";
import { editFavorites, parseFavorites, type Favorite, type Edit } from "./favorite-model";

const key = "favorites-v1";
export async function readFavorites() {
  return parseFavorites(await LocalStorage.getItem<string>(key));
}

// Keep pushed pickers, details and their parent in sync. Serialize rapid edits.
let snapshot: Favorite[] | null | undefined;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
let queue = Promise.resolve();
function update(change?: { item: Favorite; edit: Edit }) {
  let ok = false;
  queue = queue.then(async () => {
    try {
      const items = await readFavorites();
      if (change) {
        const next = editFavorites(items, change.item, change.edit);
        const encoded = JSON.stringify(next);
        parseFavorites(encoded);
        await LocalStorage.setItem(key, encoded);
        snapshot = next;
      } else snapshot = items;
      ok = true;
    } catch (error) {
      snapshot = null;
      // JSON.parse can include part of a saved favorite in its error message.
      const failure = error instanceof SyntaxError ? new Error("Saved favorites contain invalid JSON.") : error;
      const detail = failure instanceof Error ? failure.message : typeof failure === "string" ? failure : "";
      await showFailureToast(failure, {
        title: change ? "Couldn’t save favorites" : "Couldn’t read favorites",
        message: [detail, "Open Favorites and refresh."].filter(Boolean).join(" "),
      }).catch(() => undefined);
    }
    for (const listener of listeners) listener();
  });
  return queue.then(() => ok);
}
export const saveFavorite = (item: Favorite, edit: Edit) => update({ item, edit });
export const reloadFavorites = () => update();
export function useFavorites() {
  const items = useSyncExternalStore(subscribe, () => snapshot);
  useEffect(() => {
    void reloadFavorites();
  }, []);
  return items;
}

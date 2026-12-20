import { Toast, showToast } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { UnifiedJobTemplate, awxOrigin } from "./awx";

/** What is kept for a favorite: enough to list it before (or without) the live AWX row. */
export interface Favorite {
  id: number;
  type: UnifiedJobTemplate["type"];
  name: string;
}

/**
 * Favorite templates, kept in the extension's local storage and shared by every command.
 * Each AWX instance has its own list: template IDs only mean something on the server they came from.
 */
export function useFavorites() {
  const { value, setValue, isLoading } = useLocalStorage<Favorite[]>(`favorite-templates:${awxOrigin()}`, []);
  const favorites = value ?? [];

  const matches = (f: Favorite, t: { id: number; type: string }) => f.id === t.id && f.type === t.type;

  const isFavorite = (t: { id: number; type: string }) => favorites.some((f) => matches(f, t));

  async function add(t: UnifiedJobTemplate) {
    if (isFavorite(t)) return;
    await setValue([...favorites, { id: t.id, type: t.type, name: t.name }]);
    await showToast({ style: Toast.Style.Success, title: "Added to favorites", message: t.name });
  }

  async function remove(t: Favorite | UnifiedJobTemplate) {
    await setValue(favorites.filter((f) => !matches(f, t)));
    await showToast({ style: Toast.Style.Success, title: "Removed from favorites", message: t.name });
  }

  async function toggle(t: UnifiedJobTemplate) {
    if (isFavorite(t)) await remove(t);
    else await add(t);
  }

  return { favorites, isLoading, isFavorite, add, remove, toggle };
}

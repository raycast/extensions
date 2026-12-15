import { Toast, showToast } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { UnifiedJobTemplate } from "./awx";

/** What is kept for a favourite: enough to list it before (or without) the live AWX row. */
export interface Favourite {
  id: number;
  type: UnifiedJobTemplate["type"];
  name: string;
}

const STORAGE_KEY = "favourite-templates";

/** Favourite templates, kept in the extension's local storage and shared by every command. */
export function useFavourites() {
  const { value, setValue, isLoading } = useLocalStorage<Favourite[]>(STORAGE_KEY, []);
  const favourites = value ?? [];

  const matches = (f: Favourite, t: { id: number; type: string }) => f.id === t.id && f.type === t.type;

  const isFavourite = (t: { id: number; type: string }) => favourites.some((f) => matches(f, t));

  async function add(t: UnifiedJobTemplate) {
    if (isFavourite(t)) return;
    await setValue([...favourites, { id: t.id, type: t.type, name: t.name }]);
    await showToast({ style: Toast.Style.Success, title: "Added to favourites", message: t.name });
  }

  async function remove(t: Favourite | UnifiedJobTemplate) {
    await setValue(favourites.filter((f) => !matches(f, t)));
    await showToast({ style: Toast.Style.Success, title: "Removed from favourites", message: t.name });
  }

  async function toggle(t: UnifiedJobTemplate) {
    if (isFavourite(t)) await remove(t);
    else await add(t);
  }

  return { favourites, isLoading, isFavourite, add, remove, toggle };
}

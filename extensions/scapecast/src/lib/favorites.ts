import { showToast, Toast } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { Item } from "./prices";

export function useFavorites() {
  const { value, setValue, isLoading } = useLocalStorage<number[]>("favorite-items", []);
  const ids = value ?? [];

  async function toggle(item: Item) {
    const wasFavorite = ids.includes(item.id);
    await setValue(wasFavorite ? ids.filter((id) => id !== item.id) : [...ids, item.id]);
    await showToast({
      style: Toast.Style.Success,
      title: wasFavorite ? "Removed from favorites" : "Added to favorites",
      message: item.name,
    });
  }

  return { ids, isLoading, isFavorite: (item: Item) => ids.includes(item.id), toggle };
}

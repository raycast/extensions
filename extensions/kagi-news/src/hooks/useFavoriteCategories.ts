// Hook to manage favorite categories, shared by both commands

import { useCachedState } from "@raycast/utils";

export function useFavoriteCategories() {
  const [favorites, setFavorites] = useCachedState<string[]>("favorite-categories", []);

  const isFavorite = (categoryId: string) => favorites.includes(categoryId);

  const toggleFavorite = (categoryId: string) =>
    setFavorites(isFavorite(categoryId) ? favorites.filter((id) => id !== categoryId) : [...favorites, categoryId]);

  return { favorites, isFavorite, toggleFavorite };
}

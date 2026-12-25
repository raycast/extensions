import { useCachedState } from "@raycast/utils";
import { useCallback } from "react";
import { SearchResult } from "../types";

export function useFavoriteKaomoji() {
  const [favoriteKaomojis, setFavoriteKaomojis] = useCachedState<SearchResult[]>("favoriteKaomoji", []);

  const toggleFavorite = useCallback(({ id, name, description, category }: SearchResult) => {
    setFavoriteKaomojis((prev) =>
      prev.some((item) => item.name === name)
        ? prev.filter((item) => item.name !== name)
        : [...prev, { id, name, description, category }],
    );
  }, []);

  const isFavorite = useCallback(
    (kaomoji: SearchResult) => favoriteKaomojis.some((item) => item.name === kaomoji.name),
    [favoriteKaomojis],
  );

  return {
    favoriteKaomojis,
    toggleFavorite,
    isFavorite,
  };
}

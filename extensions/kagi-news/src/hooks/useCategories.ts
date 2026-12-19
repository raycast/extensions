// Hook to fetch the categories of a batch ("latest" by default), plus the special sections it offers

import { getPreferenceValues } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { Category } from "../interfaces";
import { getBatchCategories } from "../utils";
import { useFavoriteCategories } from "./useFavoriteCategories";

// Favorites first, then the rest, each group in alphabetical order
export function useCategories(batchId = "latest") {
  const { language } = getPreferenceValues<Preferences>();
  const { favorites } = useFavoriteCategories();
  const { data, isLoading, error } = useCachedPromise(getBatchCategories, [batchId, language], {
    execute: batchId !== "",
  });

  const categories = useMemo(() => {
    if (!data) return [];
    const special = (id: string, name: string): Category => ({ id, categoryId: id, name });
    return [
      ...data.categories,
      ...(data.hasOnThisDay ? [special("onthisday", "Today in History")] : []),
      ...(data.hasComingUp ? [special("comingup", "Coming Up")] : []),
      special("chaos", "Chaos Index"),
    ].sort(
      (a, b) =>
        Number(favorites.includes(b.categoryId)) - Number(favorites.includes(a.categoryId)) ||
        a.name.localeCompare(b.name),
    );
  }, [data, favorites]);

  return { batchId: data?.batchId ?? "", categories, isLoading, error };
}

import fs from "fs";
import type { FC, ReactNode } from "react";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { LocalStorage, environment } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import type { CharAlias, Character, CharacterSection } from "@/types";
import { getFilteredDataset } from "@/lib/dataset-manager";
import { buildList } from "@/lib/list";
import { useItemList } from "@/hooks/use-item-list";

const html = JSON.parse(fs.readFileSync(`${environment.assetsPath}/html.json`, "utf-8")) as {
  html_entities: { code: number; value: string }[];
};

// Create a Map for O(1) lookup instead of O(n) find operations
const htmlEntitiesMap = new Map(html.html_entities.map((entity) => [entity.code, entity.value]));

interface IListContext {
  keywords: CharAlias;
  saveKeywords: (code: number, value: string) => Promise<void>;
  list: CharacterSection[];
  loading: boolean;
  filter: string | null;
  addToRecentlyUsedItems: (item: Character) => void;
  onSearchTextChange: (text: string) => void;
  clearRecentlyUsedItems: () => void;
  removeFromRecentlyUsedItems: (item: Character) => void;
  isRecentlyUsed: (item: Character) => boolean;
  availableSets: string[];
  setDatasetFilterAnd: (filter: string | null) => void;
  findHtmlEntity: (code: number) => string | null;
  // Favorites functionality
  addToFavorites: (item: Character) => void;
  removeFromFavorites: (item: Character) => void;
  clearFavorites: () => void;
  isFavorite: (item: Character) => boolean;
}

export const ListContext = createContext<IListContext>(null as unknown as IListContext);

export const useListContext = () => useContext(ListContext);

export const ListContextProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const [datasetFilter, setDatasetFilter] = useState<string | null>(null);
  const [searchText, onSearchTextChange] = useState("");
  const [keywords, setKeywords] = useState<CharAlias>({});
  const { isLoading: loadingKeywords, error: keywordError } = usePromise(
    async () => {
      const stored = await LocalStorage.getItem<string>("keywords");
      return stored ? (JSON.parse(stored) as CharAlias) : {};
    },
    [],
    { onData: setKeywords },
  );
  const dataset = useMemo(
    () => getFilteredDataset(searchText, datasetFilter, keywords),
    [searchText, datasetFilter, keywords],
  );

  async function saveKeywords(code: number, value: string) {
    if (keywordError) throw keywordError;
    const next = { ...keywords };
    const words = [
      ...new Set(
        value
          .split(",")
          .map((word) => word.trim().toLowerCase())
          .filter(Boolean),
      ),
    ];
    if (words.length) next[code] = words;
    else delete next[code];
    await LocalStorage.setItem("keywords", JSON.stringify(next));
    setKeywords(next);
  }

  const {
    items: recentlyUsedItems,
    addItem: addToRecentlyUsedItems,
    areItemsLoaded: areRecentlyUsedItemsLoaded,
    clearItems: clearRecentlyUsedItems,
    removeItem: removeFromRecentlyUsedItems,
  } = useItemList<Character>({
    key: "recently-used-v2",
    comparator: "c",
    limit: 10,
  });

  const {
    items: favorites,
    addItem: addToFavorites,
    removeItem: removeFromFavorites,
    clearItems: clearFavorites,
    isInList: isFavorite,
    areItemsLoaded: areFavoritesLoaded,
  } = useItemList<Character>({
    key: "favorites-v1",
    comparator: "c",
    limit: 50,
  });

  const isRecentlyUsed = useCallback(
    (item: Character) => recentlyUsedItems.some((i) => i.c === item.c),
    [recentlyUsedItems],
  );

  const findHtmlEntity = useCallback((code: number) => {
    return htmlEntitiesMap.get(code) || null;
  }, []);

  const list = useMemo(
    () =>
      loadingKeywords || !areRecentlyUsedItemsLoaded || !areFavoritesLoaded
        ? []
        : buildList(dataset, recentlyUsedItems, !searchText, datasetFilter, favorites),
    [
      loadingKeywords,
      searchText,
      dataset,
      recentlyUsedItems,
      areRecentlyUsedItemsLoaded,
      areFavoritesLoaded,
      datasetFilter,
      favorites,
    ],
  );
  const loading = loadingKeywords || !areRecentlyUsedItemsLoaded || !areFavoritesLoaded;
  const availableSets = useMemo(
    () =>
      dataset.blocks
        .map((block) => block.blockName)
        .filter((s) => s !== "Recently Used")
        .sort((a, b) => a.localeCompare(b)),
    [dataset.blocks],
  );

  return (
    <ListContext.Provider
      value={{
        list,
        loading,
        filter: datasetFilter,
        addToRecentlyUsedItems,
        onSearchTextChange,
        clearRecentlyUsedItems,
        isRecentlyUsed,
        removeFromRecentlyUsedItems,
        availableSets,
        setDatasetFilterAnd: setDatasetFilter,
        keywords,
        saveKeywords,
        findHtmlEntity,
        addToFavorites,
        removeFromFavorites,
        clearFavorites,
        isFavorite,
      }}
    >
      {children}
    </ListContext.Provider>
  );
};

import { useLocalStorage } from "@raycast/utils";
import { useCallback } from "react";
import { SavedShop } from "./types";

const RECENT_KEY = "pricescout:recent-shops";
const PINNED_KEY = "pricescout:pinned-shops";
const MAX_RECENT = 12;

export function useSavedShops() {
  const {
    value: pinnedShops = [],
    setValue: setPinnedShops,
    isLoading: isLoadingPinned,
  } = useLocalStorage<SavedShop[]>(PINNED_KEY, []);

  const {
    value: recentShops = [],
    setValue: setRecentShops,
    removeValue: clearRecentStorage,
    isLoading: isLoadingRecent,
  } = useLocalStorage<SavedShop[]>(RECENT_KEY, []);

  const recordRecentShop = useCallback(
    async (shop: Omit<SavedShop, "lastVisitedAt">) => {
      const next: SavedShop[] = [
        { ...shop, lastVisitedAt: Date.now() },
        ...recentShops.filter((item) => item.domain !== shop.domain),
      ].slice(0, MAX_RECENT);
      await setRecentShops(next);
    },
    [recentShops, setRecentShops],
  );

  const removeRecentShop = useCallback(
    async (domain: string) => {
      await setRecentShops(recentShops.filter((item) => item.domain !== domain));
    },
    [recentShops, setRecentShops],
  );

  const clearRecentShops = useCallback(async () => {
    await clearRecentStorage();
  }, [clearRecentStorage]);

  const togglePinnedShop = useCallback(
    async (shop: Omit<SavedShop, "lastVisitedAt">): Promise<boolean> => {
      const exists = pinnedShops.some((item) => item.domain === shop.domain);
      const next = exists
        ? pinnedShops.filter((item) => item.domain !== shop.domain)
        : [{ ...shop, lastVisitedAt: Date.now() }, ...pinnedShops];
      await setPinnedShops(next);
      return !exists;
    },
    [pinnedShops, setPinnedShops],
  );

  const isPinned = useCallback((domain: string) => pinnedShops.some((item) => item.domain === domain), [pinnedShops]);

  return {
    pinnedShops,
    recentShops,
    isLoading: isLoadingPinned || isLoadingRecent,
    recordRecentShop,
    removeRecentShop,
    clearRecentShops,
    togglePinnedShop,
    isPinned,
  };
}

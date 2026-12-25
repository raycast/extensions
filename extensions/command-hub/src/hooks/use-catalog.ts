import { useCallback, useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { discoverCatalog } from "../discovery/catalog";
import { emptyCatalog, type Catalog } from "../domain/catalog";

export interface UseCatalogResult {
  catalog: Catalog;
  isLoading: boolean;
  error?: Error;
  refresh: () => Promise<Catalog>;
}

export function useCatalog(): UseCatalogResult {
  const { data, isLoading, error, mutate } = useCachedPromise(discoverCatalog, [], {
    keepPreviousData: true,
  });
  const fallback = useMemo(() => emptyCatalog(), []);
  const catalog = data ?? fallback;

  const refresh = useCallback(async () => {
    return mutate(discoverCatalog(), { shouldRevalidateAfter: false });
  }, [mutate]);

  return {
    catalog,
    isLoading: isLoading && !data,
    error: error instanceof Error ? error : undefined,
    refresh,
  };
}

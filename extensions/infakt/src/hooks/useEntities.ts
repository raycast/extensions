import { useEffect } from "react";

import { useCachedPromise } from "@raycast/utils";

import { fetchPage } from "@/api/request";

export type EntitiesOptions = {
  filters?: Record<string, string>;
  /** Loads every page instead of one at a time, for dropdowns and for searching the whole collection. */
  loadAll?: boolean;
  /** Set to false to wait with the request until the data is needed. */
  execute?: boolean;
};

/** A collection from inFakt, loaded 100 records at a time. */
export function useEntities<T>(path: string, { filters, loadAll = false, execute = true }: EntitiesOptions = {}) {
  const { data, error, isLoading, pagination, mutate, revalidate } = useCachedPromise(fetchPage<T>, [path, filters], {
    keepPreviousData: true,
    execute,
  });

  const hasMore = pagination?.hasMore ?? false;

  useEffect(() => {
    if (execute && loadAll && hasMore && !isLoading && !error) pagination?.onLoadMore();
    // The length tells pages apart when React skips the render in which one is loading.
  }, [execute, loadAll, hasMore, isLoading, error, data?.length]);

  return {
    data: data ?? [],
    error,
    // Between two pages nothing is loading yet, but a widget would already be saved as complete.
    isLoading: isLoading || (execute && loadAll && hasMore && !error),
    pagination,
    mutate,
    revalidate,
  };
}

/** The `mutate` of a list, passed down to the views that change its records. */
export type Mutate = ReturnType<typeof useEntities>["mutate"];

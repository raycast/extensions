import { useEffect } from "react";

import { useCachedPromise } from "@raycast/utils";

import { type Filters, fetchPage } from "@/api/request";

export type EntitiesOptions<T = unknown> = {
  filters?: Filters;
  /** Loads every page instead of one at a time, for dropdowns and for searching the whole collection. */
  loadAll?: boolean;
  /** Stops loading every page once the loaded records are all that is needed. */
  isEnough?: (records: T[]) => boolean;
  /** For widgets: the most milliseconds for all the pages, after which there is an error to show. */
  timeLimit?: number;
  /** Set to false to wait with the request until the data is needed. */
  execute?: boolean;
};

/** A collection from inFakt, loaded 100 records at a time. */
export function useEntities<T>(
  path: string,
  { filters, loadAll = false, isEnough, timeLimit, execute = true }: EntitiesOptions<T> = {},
) {
  const { data, error, isLoading, pagination, mutate, revalidate } = useCachedPromise(
    fetchPage<T>,
    [path, filters, timeLimit],
    {
      keepPreviousData: true,
      execute,
      // Widgets cannot show a toast. They show the error themselves, and waiting for the toast would hold it back.
      onError: timeLimit ? () => {} : undefined,
    },
  );

  const hasMore = pagination?.hasMore ?? false;
  const needsMore = execute && loadAll && hasMore && !error && !isEnough?.(data ?? []);

  useEffect(() => {
    if (needsMore && !isLoading) pagination?.onLoadMore();
    // The length tells pages apart when React skips the render in which one is loading.
  }, [needsMore, isLoading, data?.length]);

  return {
    data: data ?? [],
    error,
    // Between two pages nothing is loading yet, but a widget would already be saved as complete.
    isLoading: isLoading || needsMore,
    pagination,
    mutate,
    revalidate,
  };
}

/** The `mutate` of a list, passed down to the views that change its records. */
export type Mutate = ReturnType<typeof useEntities>["mutate"];

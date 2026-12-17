import { useCachedPromise, useCachedState } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { getErrorMessage } from "../utils";
import { fetchOpenWorkCounts, OpenWorkCounts } from "./open_work_gql";

export function useOpenWorkData(enabled = true) {
  const { data, error, isLoading, revalidate } = useCachedPromise(fetchOpenWorkCounts, [], {
    execute: enabled,
  });
  const [cachedCounts, setCachedCounts] = useCachedState<OpenWorkCounts | undefined>(
    "open-work-widget-counts",
    undefined,
  );
  const isDataLoading = enabled && (isLoading ?? true);
  const wasLoading = useRef(true);

  useEffect(() => {
    if (enabled && !isDataLoading && !error && data && wasLoading.current) {
      setCachedCounts(data);
    }
    wasLoading.current = isDataLoading;
  }, [data, enabled, error, isDataLoading, setCachedCounts]);

  const counts = error && cachedCounts ? cachedCounts : (data ?? cachedCounts);

  return {
    counts,
    fetchedAt: counts?.fetchedAt,
    isLoading: isDataLoading,
    error: error ? getErrorMessage(error) : undefined,
    hasCachedSnapshot: Boolean(cachedCounts),
    refresh: revalidate,
  };
}

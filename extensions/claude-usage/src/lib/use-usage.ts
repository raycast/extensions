import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { fetchUsage, UsageError } from "./usage";

/** While the card is on screen the widget keeps running, so poll for live numbers. */
const VISIBLE_REFRESH_MS = 60_000;

export function useClaudeUsage() {
  const { data, error, isLoading, revalidate } = useCachedPromise(fetchUsage, [], {
    keepPreviousData: true,
    // Widgets can't show toasts on their own; the card renders the error instead.
    onError: () => {},
  });

  useEffect(() => {
    const timer = setInterval(revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return {
    usage: data,
    error: error ? (error instanceof UsageError ? error : new UsageError("unknown", error.message)) : undefined,
    // Showing cached numbers after a failed refresh: fade them so they're not mistaken for live.
    isStale: Boolean((error && data) || data?.isFallback),
    isLoading,
    revalidate,
  };
}

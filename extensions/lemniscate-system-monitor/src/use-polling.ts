import { usePromise } from "@raycast/utils";
import { useEffect } from "react";

/** Loads data with `usePromise`, and again `delay` ms after each load ends, so slow loads never overlap. */
export function usePolling<T extends object>(load: () => Promise<T>, delay: number) {
  const result = usePromise(load, [], { failureToastOptions: { title: "Failed to load system information" } });
  const { data, error, isLoading, revalidate } = result;

  // A load can end before React renders `isLoading`, so the new `data` or `error` is what sets the next timer.
  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(revalidate, delay);
    return () => clearTimeout(timer);
  }, [data, error, isLoading, revalidate, delay]);

  return result;
}

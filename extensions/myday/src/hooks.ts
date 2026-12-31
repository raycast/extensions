import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo } from "react";
import { MyDayError } from "./myday";

// the manifest interval refreshes hidden cards only; a visible card refreshes itself
const VISIBLE_REFRESH_MS = 5 * 60_000;

export function useMyDay<T>(load: () => Promise<T>, sampleData: () => T) {
  const r = useCachedPromise(load, [], { onError: () => undefined });
  useEffect(() => {
    const id = setInterval(r.revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(id);
  }, [r.revalidate]);

  const missing = r.error instanceof MyDayError && r.error.kind === "missing";
  // Data in the cache means MyDay was on this Mac before, and may only be gone while it updates.
  // Those people never see the sample.
  const isSample = missing && r.data === undefined;
  const sample = useMemo(() => (isSample ? sampleData() : undefined), [isSample, sampleData]);

  return {
    data: sample ?? r.data,
    error: isSample ? undefined : r.error,
    isLoading: r.isLoading,
    revalidate: r.revalidate,
    missing,
    isSample,
  };
}

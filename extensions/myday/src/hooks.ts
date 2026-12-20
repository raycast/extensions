import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";

// the manifest interval refreshes hidden cards only; a visible card refreshes itself
const VISIBLE_REFRESH_MS = 5 * 60_000;

export function useMyDay<T>(load: () => Promise<T>) {
  const r = useCachedPromise(load, [], { onError: () => undefined });
  useEffect(() => {
    const id = setInterval(r.revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(id);
  }, [r.revalidate]);
  return r;
}

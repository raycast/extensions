import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { fetchLiveMarket } from "./nepse";

/** How often a visible card re-fetches. The site itself polls every ~60s. */
const VISIBLE_REFRESH_MS = 60_000;

/**
 * Cached live market data. Shows the last data immediately, refreshes on start,
 * and keeps refreshing every minute while the widget card is on screen.
 */
export function useLiveMarket() {
  const result = useCachedPromise(fetchLiveMarket, [], {
    keepPreviousData: true,
    // Widgets can't show toasts on their own; the card shows an empty state instead.
    onError: () => {},
  });

  useEffect(() => {
    const timer = setInterval(() => result.revalidate(), VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [result.revalidate]);

  return result;
}

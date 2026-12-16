/**
 * Calls `refresh` again and again while a view or widget is open, waiting `intervalMs`
 * after each refresh has finished before starting the next, so a slow read never
 * overlaps the next one. usePromise starts the first read on its own, so the first
 * scheduled refresh is one interval after the view opens
 */

import { useEffect } from "react";

/** Converts the "Live Refresh Cadence" preference into milliseconds */
export function cadenceToMs(cadence: Preferences["refreshCadence"]): number {
  switch (cadence) {
    case "1s":
      return 1000;
    case "2s":
      return 2000;
    case "5s":
      return 5000;
  }
}

export function usePolling(refresh: () => Promise<unknown>, intervalMs: number) {
  useEffect(() => {
    let isCancelled = false;
    let timer: NodeJS.Timeout | undefined = undefined;

    async function tick() {
      await refresh();
      if (!isCancelled) {
        timer = setTimeout(tick, intervalMs);
      }
    }
    timer = setTimeout(tick, intervalMs);

    // Runs when the view closes (or the interval changes): stop scheduling
    return () => {
      isCancelled = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, [refresh, intervalMs]);
}

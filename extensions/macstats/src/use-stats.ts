import { useEffect, useRef, useState } from "react";
import { getStats, Stats } from "./system";

type LiveStats = { stats?: Stats; error?: Error; isLoading: boolean };

/**
 * Live stats, refreshed every `intervalMs` while the view or widget is mounted.
 * Errors are caught so a widget run always finishes (`isLoading` turns false) instead of stopping.
 */
export function useStats(intervalMs = 2000, onSample?: (stats: Stats) => void): LiveStats {
  const [state, setState] = useState<LiveStats>({ isLoading: true });
  const onSampleRef = useRef(onSample);
  onSampleRef.current = onSample;

  useEffect(() => {
    let active = true;
    const load = () =>
      getStats()
        .then((stats) => {
          if (!active) return;
          setState({ stats, isLoading: false });
          onSampleRef.current?.(stats);
        })
        .catch((error: Error) => active && setState((s) => ({ ...s, error, isLoading: false })));
    load();
    const timer = setInterval(load, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [intervalMs]);

  return state;
}

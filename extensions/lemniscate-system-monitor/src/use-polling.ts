import { useEffect } from "react";

/** Runs `task` on mount and again `delay` ms after each run ends, so slow runs never overlap. */
export function usePolling(task: () => Promise<void>, delay: number) {
  useEffect(() => {
    let timer: NodeJS.Timeout;
    let stopped = false;
    async function tick() {
      await task();
      if (!stopped) timer = setTimeout(tick, delay);
    }
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
}

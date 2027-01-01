import { useEffect, useRef } from "react";

// Background refresh for a screen: calls `tick` every `ms` while `enabled`.
// The latest callback is read through a ref, so re-renders (new revalidate
// identities, changing keys) never restart the timer — ticks stay evenly spaced.
//
// Pair with `isLoading={isLoading && !data}` on the view: useCachedPromise
// flips isLoading on every revalidate, which would flash Raycast's loading bar
// on each tick. Live screens should only show it on the very first load.
export function usePoll(tick: () => void, ms: number, enabled = true): void {
  const ref = useRef(tick);
  ref.current = tick;
  useEffect(() => {
    if (!enabled) return;
    const t = setInterval(() => ref.current(), ms);
    return () => clearInterval(t);
  }, [ms, enabled]);
}

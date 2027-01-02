import { useCallback, useRef } from "react";

/**
 * Returns `runExclusive(fn)`: runs `fn` unless another call from the same component is still running, so a
 * double-pressed shortcut cannot start a second refund or cancellation while the first one is being confirmed
 * or sent. Returns undefined when the call was skipped.
 */
export const useInFlightGuard = () => {
  const inFlight = useRef(false);
  return useCallback(async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    try {
      return await fn();
    } finally {
      inFlight.current = false;
    }
  }, []);
};

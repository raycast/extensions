import { useRef } from "react";

// Ignores calls while `action` is still running, so overlapping runs can't finish out of order.
export function useSingleFlight(action: () => Promise<void>) {
  const running = useRef(false);
  return async () => {
    if (running.current) return;
    running.current = true;
    try {
      await action();
    } finally {
      running.current = false;
    }
  };
}

import { useEffect, useState } from "react";

export function useNow(intervalMs: number, enabled: boolean): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return;
    const handle = setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => clearInterval(handle);
  }, [intervalMs, enabled]);

  return nowMs;
}

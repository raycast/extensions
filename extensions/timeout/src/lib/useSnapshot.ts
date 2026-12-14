import { useCallback, useEffect, useState } from "react";
import { getSnapshot, Snapshot } from "./scheduler";

/**
 * Loads timeouts and state and reloads them every `refreshMs` while the view is mounted.
 * `reload` re-reads right away, e.g. after an action.
 */
export function useSnapshot(refreshMs: number) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [now, setNow] = useState(Date.now());

  const reload = useCallback(async () => {
    try {
      setSnapshot(await getSnapshot());
    } catch {
      setSnapshot((current) => current ?? { timeouts: [], state: { timeouts: {} } });
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    reload();
    const interval = setInterval(reload, refreshMs);
    return () => clearInterval(interval);
  }, [reload, refreshMs]);

  return { snapshot, now, reload, isLoading: snapshot === undefined };
}

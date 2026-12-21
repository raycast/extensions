import { usePromise } from "@raycast/utils";
import { useEffect, useState } from "react";
import { nudgeSchedulerIfOverdue } from "./refresh";
import { getSnapshot } from "./scheduler";

/**
 * Loads timeouts and state and reloads them every `refreshMs` while the view is mounted.
 * `snapshot` stays undefined until the first successful read; check `error` for a failed one.
 */
export function useSnapshot(refreshMs: number) {
  const { data, error, isLoading, revalidate } = usePromise(getSnapshot);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
      revalidate();
    }, refreshMs);
    return () => clearInterval(interval);
  }, [refreshMs]);

  // Keep `now` in step with the data it is compared against.
  useEffect(() => {
    setNow(Date.now());
    nudgeSchedulerIfOverdue(data);
  }, [data]);

  return { snapshot: data, error, isLoading, reload: revalidate, now };
}

import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { sync } from "../api";

/**
 * While a view is open, pulls new messages from Signal right away and then every `intervalMs`.
 * Each sync starts signal-cli (a JVM), so keep the interval in the tens of seconds.
 * Calls `onSynced` after every sync that ran, so the view can re-read the local store.
 */
export function useBackgroundSync(onSynced: () => void, intervalMs = 20_000): { isSyncing: boolean } {
  const [isSyncing, setSyncing] = useState(false);
  const callback = useRef(onSynced);
  callback.current = onSynced;
  const reportedError = useRef(false);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      setSyncing(true);
      try {
        const res = await sync();
        reportedError.current = false;
        if (res.ran && !cancelled) callback.current();
      } catch (err) {
        // Report once per streak of failures, not on every interval.
        if (!reportedError.current && !cancelled) {
          reportedError.current = true;
          await showFailureToast(err, { title: "Signal sync failed" });
        }
      } finally {
        if (!cancelled) setSyncing(false);
      }
    }
    run();
    const t = setInterval(run, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [intervalMs]);

  return { isSyncing };
}

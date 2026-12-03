import { useCachedState } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  describeError,
  loadSessionWindowsForSession,
  type RexSessionWindow,
  type RexSessionWindowsLoadFailure,
} from "./rex";
import type { RexSession } from "../types";

// Module-level so useCachedState's setter (which depends on its initial value) stays stable.
const NO_WINDOWS: Record<string, RexSessionWindow[]> = {};

/**
 * Loads each session's windows independently and shows them as they arrive.
 *
 * Windows are cached per session across launches, so the last known tabs and process icons show at
 * once. Results are keyed by session rather than by the whole session list, so a change to that list
 * never swaps in an older snapshot. A load started before a refresh is ignored once the refresh
 * begins, so a slow, older answer cannot replace a newer one.
 */
export function useSessionWindows(sessions: RexSession[], getKey: (session: RexSession) => string, enabled: boolean) {
  const [windowsByKey, setWindowsByKey] = useCachedState("session-windows", NO_WINDOWS);
  const [failures, setFailures] = useState<Record<string, RexSessionWindowsLoadFailure>>({});
  const [pending, setPending] = useState(0);
  const generation = useRef(0);
  const latest = useRef({ sessions, getKey, setWindowsByKey });
  latest.current = { sessions, getKey, setWindowsByKey };

  const revalidate = useCallback(async () => {
    const current = ++generation.current;
    // Read everything through a ref so revalidate stays stable and the effect below runs only
    // when the session set or the toggle changes, never on every render.
    const { sessions: targets, getKey: keyOf, setWindowsByKey: setWindows } = latest.current;
    const keys = new Set(targets.map(keyOf));

    // Drop cached windows for sessions that no longer exist.
    setWindows((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => keys.has(key))));
    setFailures({});
    setPending(targets.length);

    await Promise.allSettled(
      targets.map(async (session) => {
        const key = keyOf(session);

        try {
          const { windows } = await loadSessionWindowsForSession(session);

          if (current === generation.current) {
            setWindows((previous) => ({ ...previous, [key]: windows }));
          }
        } catch (error) {
          if (current === generation.current) {
            setFailures((previous) => ({
              ...previous,
              [key]: { session_id: session.session_id, session_label: session.label, message: describeError(error) },
            }));
          }
        } finally {
          if (current === generation.current) {
            setPending((count) => Math.max(0, count - 1));
          }
        }
      }),
    );
  }, []);

  // Reload only when the set of sessions changes, not when the list is rebuilt with the same sessions.
  const sessionsKey = sessions.map(getKey).join("\n");

  useEffect(() => {
    if (enabled && sessionsKey) {
      void revalidate();
    } else {
      generation.current++;
      setPending(0);
    }
  }, [enabled, sessionsKey, revalidate]);

  return {
    windowsByKey,
    failedSessions: Object.values(failures),
    isLoading: enabled && pending > 0,
    revalidate,
  };
}

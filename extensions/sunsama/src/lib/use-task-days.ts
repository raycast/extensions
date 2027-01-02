import { useEffect, useState } from "react";
import { DayTasks, getActiveTimers, withActiveTimers } from "./sunsama-client";
import { AuthRequiredError, reportError } from "./errors";
import { taskActions } from "./task-actions";
import { useAccountPromise } from "./use-account-promise";

/**
 * The tasks a list shows, by day, with running timers folded in, the clock
 * that ticks them, and the actions that change them.
 *
 * `load` must be a stable, module-level function: its cache is keyed on it.
 */
export function useTaskDays(
  load: (key: string) => Promise<DayTasks[]>,
  key: string,
) {
  // useCachedPromise paints the last-seen tasks instantly on open, then
  // revalidates in the background (top loading bar) — no waiting for a fetch.
  const { data, isLoading, error, revalidate, mutate } = useAccountPromise(
    load,
    [key],
    { onError: (error) => reportError(error, "Failed to load tasks") },
  );
  // Separate request so the list paints as soon as the tasks land; the timers
  // only decorate rows. Failing to read them must not empty the list.
  const { data: timers, revalidate: revalidateTimers } = useAccountPromise(
    getActiveTimers,
    [],
    { onError: () => undefined },
  );

  // Signed out while the list was open: its tasks may not be the next account's.
  const signedOut = error instanceof AuthRequiredError;
  const days = (signedOut ? [] : (data ?? [])).map((d) => ({
    ...d,
    tasks: withActiveTimers(d.tasks, timers ?? []),
  }));

  // Tick every second while any task has a running timer, so the elapsed
  // indicator stays live without refetching. A running timer with no known
  // start has nothing to animate.
  const [now, setNow] = useState(() => Date.now());
  const hasRunningTimer = days.some((d) => d.tasks.some((t) => t.timerStart));
  useEffect(() => {
    if (!hasRunningTimer) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [hasRunningTimer]);

  /** Reload the tasks and the timers on them. */
  function refresh() {
    revalidate();
    revalidateTimers();
  }

  return {
    days,
    isLoading,
    // Only when there is nothing to show; over cached tasks the toast is enough.
    error: data === undefined || signedOut ? error : undefined,
    now,
    revalidate: refresh,
    actions: taskActions(mutate, revalidateTimers),
  };
}

import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import { listProjects } from "@/lib/projects";
import { readActivity } from "@/lib/runs/activity";
import { listRuns, readRun } from "@/lib/runs/store";
import { listRunningSessions } from "@/lib/sessions";

const POLL_MS = 2000;
const IDLE_POLL_MS = 5000;
const SESSIONS_POLL_MS = 5000;

/** Re-runs `revalidate` every `intervalMs` while `active` is true. */
function usePolling(active: boolean, revalidate: () => void, intervalMs = POLL_MS) {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(revalidate, intervalMs);
    return () => clearInterval(timer);
  }, [active, revalidate, intervalMs]);
}

/** Polled fast while a run is active, and slower otherwise, so a run started elsewhere in Raycast shows up. */
export function useRuns() {
  const result = usePromise(listRuns, []);
  const active = Boolean(result.data?.some((run) => run.isActive));
  usePolling(true, result.revalidate, active ? POLL_MS : IDLE_POLL_MS);
  return result;
}

export function useRun(runId: string) {
  const result = usePromise(readRun, [runId]);
  usePolling(Boolean(result.data?.isActive), result.revalidate);
  return result;
}

/** What a run is doing now, read from its event log; refreshed while the run is active. */
export function useRunActivity(dir: string, active: boolean) {
  const result = usePromise(readActivity, [dir]);
  usePolling(active, result.revalidate);
  // A run may end between two polls: read its last events once when it stops.
  const wasActive = useRef(active);
  useEffect(() => {
    if (wasActive.current && !active) result.revalidate();
    wasActive.current = active;
  }, [active, result.revalidate]);
  return result;
}

export function useProjects() {
  return usePromise(listProjects, []);
}

/** Sessions held by a live Unharnessed process. Polled while shown, since one may start anywhere. */
export function useRunningSessions() {
  const result = usePromise(listRunningSessions, []);
  usePolling(true, result.revalidate, SESSIONS_POLL_MS);
  return result;
}

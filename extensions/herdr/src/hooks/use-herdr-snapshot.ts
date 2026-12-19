import { useEffect, useRef } from "react";
import { useCachedPromise } from "@raycast/utils";
import { getSnapshot, selectedMachine, targetId } from "../lib/herdr";
import { getRefreshIntervalMs } from "../lib/preferences";
import { pinSession, resolveStoredSession } from "../lib/session-selection";
import type { HerdrSnapshot } from "../lib/types";

/**
 * The Session every command resolves to. Read from persisted state rather than
 * through resolveSession: that would return this view's own pin first, and the
 * view could never notice a selection made in another command.
 */
export function useSelectedSession() {
  return useCachedPromise(() => resolveStoredSession(), [], { keepPreviousData: true });
}

interface TargetSnapshot {
  targetKey?: string;
  snapshot: HerdrSnapshot;
}

/**
 * The Snapshot only when it belongs to `targetKey`. The cache keeps the previous
 * target's data while the next one loads, and rendering that as if it were this
 * target showed one machine/session's resources under another's name.
 */
export function snapshotOfSession(data: TargetSnapshot | undefined, targetKey?: string): HerdrSnapshot | undefined {
  return data && data.targetKey === targetKey ? data.snapshot : undefined;
}

export function useHerdrSnapshot() {
  const selected = useSelectedSession();
  const session = selected.data;
  const machine = selectedMachine();
  const target = machine ?? session;
  const key = target === undefined ? undefined : targetId(target);
  // Aborting the in-flight snapshot on revalidate keeps refresh ticks from
  // stacking subprocesses behind a slow server.
  const abortable = useRef<AbortController>(null);
  // A machine profile owns a different session namespace from local sessions.
  const result = useCachedPromise(
    async (targetKey: string | undefined): Promise<TargetSnapshot> => ({
      targetKey,
      snapshot: await getSnapshot(abortable.current?.signal, target),
    }),
    [key],
    { keepPreviousData: true, abortable, execute: key !== undefined },
  );
  const interval = getRefreshIntervalMs();

  // Both halves refresh: without the selection, a command left open kept
  // targeting the Session it started with after the user selected another.
  useEffect(() => {
    const timer = setInterval(() => {
      void selected.revalidate();
      void result.revalidate();
    }, interval);
    return () => clearInterval(timer);
  }, [interval, result.revalidate, selected.revalidate]);

  // Actions resolve the Session themselves, so the view pins what it displays:
  // otherwise a selection made elsewhere would retarget them mid-view.
  useEffect(() => {
    if (session === undefined) return;
    return pinSession(session);
  }, [session]);

  // A hook that is not executing reports itself as not loading, so the target
  // lookup carries both the loading state and its own failure.
  const data = snapshotOfSession(result.data, key);
  return {
    ...result,
    data,
    session: target,
    isLoading: selected.isLoading || result.isLoading || (key !== undefined && data === undefined && !result.error),
    error: result.error ?? selected.error,
  };
}

import { LocalStorage } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";

/** LocalStorage key for completed unlock-graph node ids. */
export const UNLOCK_PROGRESS_STORAGE_KEY = "unlock-path-completed";

export type UnlockProgressMap = Record<string, boolean>;

export function isUnlockStepComplete(progress: UnlockProgressMap | undefined, id: string): boolean {
  return Boolean(progress?.[id]);
}

export function countCompletedSteps(progress: UnlockProgressMap | undefined, stepIds: string[]): number {
  return stepIds.reduce((count, id) => count + (isUnlockStepComplete(progress, id) ? 1 : 0), 0);
}

export function withToggledStep(progress: UnlockProgressMap | undefined, id: string): UnlockProgressMap {
  const next: UnlockProgressMap = { ...(progress ?? {}) };
  if (next[id]) {
    delete next[id];
  } else {
    next[id] = true;
  }
  return next;
}

export function withStepsMarked(
  progress: UnlockProgressMap | undefined,
  stepIds: string[],
  completed: boolean,
): UnlockProgressMap {
  const next: UnlockProgressMap = { ...(progress ?? {}) };
  for (const id of stepIds) {
    if (completed) {
      next[id] = true;
    } else {
      delete next[id];
    }
  }
  return next;
}

export function progressLabel(done: number, total: number): string {
  if (total <= 0) {
    return "0/0";
  }
  return `${done}/${total}`;
}

async function readProgress(): Promise<UnlockProgressMap> {
  const raw = await LocalStorage.getItem(UNLOCK_PROGRESS_STORAGE_KEY);
  if (typeof raw !== "string" || !raw) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return parsed as UnlockProgressMap;
  } catch {
    return {};
  }
}

async function writeProgress(progress: UnlockProgressMap): Promise<void> {
  await LocalStorage.setItem(UNLOCK_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
}

/**
 * Optimistic progress store. Updates React state immediately, then persists.
 * Prefer one shared instance in the root command and pass setters into pushed views
 * so destination counts stay in sync.
 */
export function useUnlockProgress() {
  const [progress, setProgressState] = useState<UnlockProgressMap>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await readProgress();
      if (!cancelled) {
        setProgressState(stored);
        setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setProgress = useCallback(async (next: UnlockProgressMap) => {
    setProgressState(next);
    await writeProgress(next);
  }, []);

  const clearProgress = useCallback(async () => {
    setProgressState({});
    await LocalStorage.removeItem(UNLOCK_PROGRESS_STORAGE_KEY);
  }, []);

  return { progress, setProgress, clearProgress, isLoading };
}

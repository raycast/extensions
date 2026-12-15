import { useLocalStorage } from "@raycast/utils";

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

/**
 * Shared unlock progress store backed by `useLocalStorage`.
 * Prefer one instance in the root command and pass setters into pushed views
 * so destination counts stay in sync.
 */
export function useUnlockProgress() {
  const { value, setValue, removeValue, isLoading } = useLocalStorage<UnlockProgressMap>(
    UNLOCK_PROGRESS_STORAGE_KEY,
    {},
  );

  return {
    progress: value ?? {},
    setProgress: setValue,
    clearProgress: removeValue,
    isLoading,
  };
}

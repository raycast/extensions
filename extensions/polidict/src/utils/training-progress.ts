import type { TrainingProgress } from "../components/MixedTrainingRouter";

/** Counts each word once: retries of missed words don't move the counter. */
export function formatTrainingProgress(currentIndex: number, itemCount: number, progress?: TrainingProgress): string {
  const current = (progress?.offset ?? 0) + Math.min(currentIndex + 1, itemCount);
  return `${current}/${progress?.total ?? itemCount}`;
}

interface ProgressBatch {
  offset: number;
  items: { length: number };
}

/**
 * Total for the counter: the session ends at the last batch that will still be
 * shown, so batches skipped at the end don't leave it short of the total.
 */
export function getTrainingProgressTotal<T extends ProgressBatch>(
  batches: T[],
  currentIndex: number,
  isSkipped: (batch: T) => boolean,
): number {
  for (let index = batches.length - 1; index >= currentIndex; index--) {
    const batch = batches[index];
    if (index === currentIndex || !isSkipped(batch)) {
      return batch.offset + batch.items.length;
    }
  }
  return 0;
}

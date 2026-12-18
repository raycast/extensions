import type { ConfirmedStateStore } from "../../confirmed-state/format";

const RECENT_READ_WINDOW_MILLISECONDS = 10_000;

export function getLatestReadFinishedAtEpochMilliseconds(store: ConfirmedStateStore): number | null {
  const readTimes = [store.listeningMode, store.conversationAwareness].flatMap((record) =>
    record ? [record.latestReadFinishedAtEpochMilliseconds] : [],
  );
  return readTimes.length > 0 ? Math.max(...readTimes) : null;
}

export function hasLatestReadFinishedRecently(store: ConfirmedStateStore, nowEpochMilliseconds: number): boolean {
  const latestReadFinishedAt = getLatestReadFinishedAtEpochMilliseconds(store);
  return latestReadFinishedAt !== null && nowEpochMilliseconds - latestReadFinishedAt < RECENT_READ_WINDOW_MILLISECONDS;
}

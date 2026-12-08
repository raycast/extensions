import type PerspecTask from "@perspectask/sdk";
import type { Task } from "@perspectask/sdk";
import { useCachedPromise } from "@raycast/utils";
import { useMemo } from "react";
import { unwrap } from "../lib/api";
import { localDayStart } from "../lib/time";

/** Done tasks are included by default, so titles of parents and of old timers always resolve. */
export function useTasks(client: PerspecTask, { includeDone = true }: { includeDone?: boolean } = {}) {
  const result = useCachedPromise(
    async (done: boolean) => unwrap(client.tasks.list({ showCompleted: done })),
    [includeDone],
    {
      keepPreviousData: true,
      failureToastOptions: { title: "Could not load your tasks" },
    },
  );
  const tasksById = useMemo(
    () => new Map<string, Task>((result.data ?? []).filter((task) => task.id).map((task) => [task.id as string, task])),
    [result.data],
  );
  return { ...result, tasks: result.data ?? [], tasksById };
}

export function useTimerStatus(client: PerspecTask) {
  return useCachedPromise(async () => unwrap(client.timers.status({ day_start: localDayStart() })), [], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could not load your timer" },
  });
}

/** Newest first; enough entries to find the last few tasks even after many timers on one task. */
export function useRecentTimers(client: PerspecTask, limit = 200) {
  return useCachedPromise(async (max: number) => unwrap(client.timers.list({ limit: max })), [limit], {
    keepPreviousData: true,
    failureToastOptions: { title: "Could not load your timers" },
  });
}

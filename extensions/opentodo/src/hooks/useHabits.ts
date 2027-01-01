import { useMemo } from "react";
import { useCachedPromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import type { HabitLogInput, Task } from "../api/types";
import { scopePrefix } from "../lib/cache";
import { getLocalTimeZone, getLocalToday } from "../lib/dates";
import {
  habitCheckIns,
  optimisticHabitLog,
  submitHabitLog,
} from "../lib/habits";

export function useHabits(
  tasks: Task[] | undefined,
  { enabled = true, graduated = false, silent = false } = {},
) {
  const timezone = getLocalTimeZone();
  const result = useCachedPromise(
    async ({
      zone,
      scope,
      includeGraduated,
    }: {
      zone: string;
      includeGraduated: boolean;
      scope: string;
    }) =>
      getOpenTodoClient(scope).listHabits({
        timezone: zone,
        graduated: includeGraduated,
      }),
    [{ zone: timezone, includeGraduated: graduated, scope: scopePrefix() }],
    { execute: enabled, ...(silent ? { onError: () => {} } : {}) },
  );
  const today = result.data?.today ?? getLocalToday();

  const records = useMemo(
    () => habitCheckIns(tasks ?? [], today),
    [tasks, today],
  );

  async function logHabit(id: string, input: HabitLogInput) {
    return result.mutate(
      submitHabitLog(getOpenTodoClient(), id, { ...input, timezone }),
      {
        optimisticUpdate: (prev) => ({
          today,
          habits: (prev?.habits ?? []).map((h) =>
            h.id === id ? optimisticHabitLog(h, input, today) : h,
          ),
        }),
        rollbackOnError: true,
        shouldRevalidateAfter: true,
      },
    );
  }

  return {
    ...result,
    records,
    today,
    habits: result.data?.habits ?? [],
    logHabit,
  };
}

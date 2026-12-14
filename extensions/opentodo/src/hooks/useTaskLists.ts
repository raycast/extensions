import { useCachedPromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import { scopePrefix } from "../lib/cache";
import { loadTaskLists, type TaskListRequest } from "../lib/task-lists";
import type { OptimisticMutator, useOpenTodoData } from "./useOpenTodoData";

export function useTaskLists(
  core: ReturnType<typeof useOpenTodoData>,
  requests: TaskListRequest[],
) {
  const { data: snapshot } = core;
  const enabled = requests.length > 0;
  const {
    data,
    isLoading,
    revalidate: refreshLists,
    mutate,
  } = useCachedPromise(
    async ({
      requests,
      scope,
    }: {
      requests: TaskListRequest[];
      scope: string;
    }) => loadTaskLists(getOpenTodoClient(scope), requests),
    [{ requests, scope: scopePrefix() }],
    {
      execute: enabled,
      keepPreviousData:
        typeof requests[0] === "object" && Boolean(requests[0].liveSearchScope),
    },
  );

  // Apply the same optimistic changes as My Tasks. Only the server determines
  // which rows still match the query and how they should be ordered.
  const optimisticMutate: OptimisticMutator = (request, update, options) => {
    const pending = core.optimisticMutate(request, update, options);
    if (!enabled || !snapshot) return pending;
    return mutate(pending, {
      optimisticUpdate: (previous) =>
        previous &&
        Object.fromEntries(
          Object.entries(previous).map(([id, view]) => [
            id,
            {
              ...view,
              tasks: update({ ...snapshot, tasks: view.tasks }).tasks.filter(
                (t) => !t.deleted_at,
              ),
            },
          ]),
        ),
      rollbackOnError: true,
      shouldRevalidateAfter: true,
    });
  };

  async function revalidate() {
    await Promise.all([core.revalidate(), enabled && refreshLists()]);
  }

  return {
    views: enabled ? data : undefined,
    isLoading: enabled && isLoading,
    optimisticMutate,
    revalidate,
  };
}

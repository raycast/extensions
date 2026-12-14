import { useCachedPromise } from "@raycast/utils";
import { getOpenTodoClient } from "../api/instance";
import { scopePrefix } from "../lib/cache";
import { loadSavedViews } from "../lib/saved-views";
import type { OptimisticMutator, useOpenTodoData } from "./useOpenTodoData";

export function useSavedViewTasks(
  core: ReturnType<typeof useOpenTodoData>,
  ids: string[],
) {
  const { data: snapshot } = core;
  const enabled = ids.length > 0;
  const {
    data,
    isLoading,
    revalidate: refreshViews,
    mutate,
  } = useCachedPromise(
    async ({ ids, scope }: { ids: string[]; scope: string }) =>
      loadSavedViews(getOpenTodoClient(scope), ids),
    [{ ids, scope: scopePrefix() }],
    { execute: enabled },
  );

  // Apply the same optimistic changes as My Tasks. Only the server determines
  // which rows still match the saved query and how they should be ordered.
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
    await Promise.all([core.revalidate(), enabled && refreshViews()]);
  }

  return {
    views: enabled ? data : undefined,
    isLoading: enabled && isLoading,
    optimisticMutate,
    revalidate,
  };
}

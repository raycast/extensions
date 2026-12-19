import { useCachedPromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { isOpenTodoApiError } from "../api/errors";
import { getOpenTodoClient } from "../api/instance";
import {
  applyOptimisticCachedSnapshot,
  OpenTodoCoreSnapshot,
  readCachedSnapshot,
  scopePrefix,
  writeCachedSnapshot,
} from "../lib/cache";
import { computeTaskAvailability, TaskAvailabilityMap } from "../lib/urgency";
import { WorkspacePartitioner } from "../lib/workspaces";

export type { OpenTodoCoreSnapshot };

async function safeCall<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      isOpenTodoApiError(err) &&
      (err.isTokenRestricted() || err.isInsufficientScope() || err.isNotFound())
    ) {
      return fallback;
    }
    throw err;
  }
}

export async function fetchOpenTodoSnapshot(
  includeDeleted = false,
  scope = scopePrefix(),
): Promise<OpenTodoCoreSnapshot> {
  const client = getOpenTodoClient(scope);
  const [
    me,
    workspaces,
    projects,
    sections,
    labels,
    tasks,
    views,
    fields,
    notes,
    runningRes,
  ] = await Promise.all([
    client.getMe(),
    client.listWorkspaces(),
    client.listProjects({ include_deleted: includeDeleted || undefined }),
    client.listSections(),
    client.listLabels(),
    client.listTasks({ include_deleted: includeDeleted || undefined }),
    safeCall(() => client.listViews(), []),
    safeCall(() => client.listFields(), []),
    safeCall(
      () => client.listNotes({ include_deleted: includeDeleted || undefined }),
      [],
    ),
    safeCall(() => client.getRunningTimeEntry(), { entry: null }),
  ]);

  const snapshot: OpenTodoCoreSnapshot = {
    me,
    workspaces,
    projects,
    sections,
    labels,
    tasks,
    views,
    fields,
    notes,
    runningEntry: runningRes.entry ?? null,
  };
  writeCachedSnapshot(snapshot, includeDeleted, scope);
  return snapshot;
}

export type OptimisticUpdater = (
  prev: OpenTodoCoreSnapshot,
) => OpenTodoCoreSnapshot;
export type OptimisticMutator = <R>(
  apiPromise: Promise<R>,
  updater: OptimisticUpdater,
  options?: {
    revalidateAfter?: boolean;
    commitUpdater?: (
      prev: OpenTodoCoreSnapshot,
      result: R,
    ) => OpenTodoCoreSnapshot;
  },
) => Promise<R>;

export function useOpenTodoData(options?: {
  includeDeleted?: boolean;
  silentError?: boolean;
}) {
  const includeDeleted = options?.includeDeleted ?? false;
  const scope = scopePrefix();
  const initialData = useMemo(
    () => readCachedSnapshot(includeDeleted, scope),
    [includeDeleted, scope],
  );

  const { data, isLoading, error, revalidate, mutate } = useCachedPromise(
    fetchOpenTodoSnapshot,
    [includeDeleted, scope],
    {
      initialData,
      ...(options?.silentError
        ? { onError: () => {} }
        : { failureToastOptions: { title: "Failed to sync with OpenTodo" } }),
    },
  );

  const hasTaskState = data?.tasks.some((t) => t.task_state) ?? false;

  /**
   * Applies an instant 0ms optimistic update to the UI + synchronous cache, runs the API call
   * in the background, rolls back both UI state and persistent cache cleanly on error,
   * and optionally refreshes silently afterward.
   */
  const optimisticMutate: OptimisticMutator = useCallback(
    async <R>(
      apiPromise: Promise<R>,
      updater: OptimisticUpdater,
      opts?: {
        revalidateAfter?: boolean;
        commitUpdater?: (
          prev: OpenTodoCoreSnapshot,
          result: R,
        ) => OpenTodoCoreSnapshot;
      },
    ): Promise<R> => {
      const { commit, rollback } = applyOptimisticCachedSnapshot(updater);
      try {
        const result = await mutate(apiPromise, {
          optimisticUpdate: (prev) => (prev ? updater(prev) : prev),
          rollbackOnError: true,
          // One completion can release dependencies and the next step in a sequence.
          shouldRevalidateAfter: opts?.revalidateAfter || hasTaskState,
        });
        commit(
          opts?.commitUpdater
            ? (prev) => opts.commitUpdater!(prev, result)
            : undefined,
        );
        return result;
      } catch (err) {
        rollback();
        throw err;
      }
    },
    [mutate, hasTaskState],
  );

  const partitioner = useMemo(() => {
    if (!data) return null;
    return new WorkspacePartitioner(data.workspaces, data.projects, data.tasks);
  }, [data]);

  const availability: TaskAvailabilityMap | null = useMemo(() => {
    if (!data) return null;
    return computeTaskAvailability(data.tasks, data.projects, data.sections);
  }, [data]);

  return {
    data,
    /** Only report loading when we have NO cached data yet, so background refreshes never flash spinners */
    isLoading: isLoading && !data,
    isRefreshing: isLoading,
    error,
    revalidate,
    mutate,
    optimisticMutate,
    partitioner,
    availability,
  };
}

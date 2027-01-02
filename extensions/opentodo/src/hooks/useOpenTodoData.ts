import { useCachedPromise } from "@raycast/utils";
import { useCallback, useMemo } from "react";
import { isOpenTodoApiError, ServerUpdateRequiredError } from "../api/errors";
import type { TimeEntry } from "../api/types";
import { getOpenTodoClient } from "../api/instance";
import {
  applyOptimisticCachedSnapshot,
  OpenTodoCoreSnapshot,
  readCachedSnapshot,
  scopePrefix,
  snapshotScope,
  writeCachedSnapshot,
} from "../lib/cache";
import {
  ALL_WORKSPACES_ID,
  resolveWorkspaceSelection,
  WorkspacePartitioner,
  type WorkspaceSelection,
} from "../lib/workspaces";

export type { OpenTodoCoreSnapshot };

async function safeCall<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      isOpenTodoApiError(err) &&
      (err.isTokenRestricted() || err.isInsufficientScope())
    ) {
      return fallback;
    }
    throw err;
  }
}

async function fetchOpenTodoSnapshot(
  includeDeleted = false,
  scope = scopePrefix(),
  selection?: WorkspaceSelection,
): Promise<OpenTodoCoreSnapshot> {
  const client = getOpenTodoClient(scope);
  const workspaceList = client.listWorkspaces();
  const taskParams = { include_deleted: includeDeleted || undefined };
  // Only a workspace-scoped request excludes dependencies in other workspaces.
  // Aggregate screens like the menu bar need the token's full reach.
  const taskList = selection
    ? workspaceList.then((items) => {
        const { selectedId } = resolveWorkspaceSelection(items, selection);
        return selectedId
          ? client.listTasks({ ...taskParams, workspace_id: selectedId })
          : [];
      })
    : client.listTasks(taskParams);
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
    runningEntry,
  ] = await Promise.all([
    client.getMe(),
    workspaceList,
    client.listProjects({ include_deleted: includeDeleted || undefined }),
    client.listSections(),
    client.listLabels(),
    taskList,
    safeCall(() => client.listViews(), []),
    safeCall(() => client.listFields(), []),
    safeCall(
      () => client.listNotes({ include_deleted: includeDeleted || undefined }),
      [],
    ),
    safeCall(async () => (await client.getRunningTimeEntry()).entry, null),
  ]);

  const snapshot: OpenTodoCoreSnapshot = {
    capabilities: await client.capabilities(),
    me,
    workspaces,
    projects,
    sections,
    labels,
    tasks,
    views,
    fields,
    notes,
    runningEntry,
  };
  writeCachedSnapshot(
    snapshot,
    includeDeleted,
    scope,
    snapshotScope(scope, selection),
  );
  return snapshot;
}

export type OptimisticUpdater = (
  prev: OpenTodoCoreSnapshot,
) => OpenTodoCoreSnapshot;
export function clearRunningEntry(entry: TimeEntry): OptimisticUpdater {
  return (prev) =>
    prev.runningEntry?.id === entry.id ? { ...prev, runningEntry: null } : prev;
}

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
  workspace?: WorkspaceSelection;
}) {
  const includeDeleted = options?.includeDeleted ?? false;
  const scope = scopePrefix();
  const selection =
    options?.workspace?.id === ALL_WORKSPACES_ID
      ? undefined
      : options?.workspace;
  const cacheScope = snapshotScope(scope, selection);
  const initialData = useMemo(
    () => readCachedSnapshot(includeDeleted, cacheScope),
    [includeDeleted, cacheScope],
  );

  const {
    data: snapshot,
    isLoading,
    error,
    revalidate,
    mutate,
  } = useCachedPromise(
    fetchOpenTodoSnapshot,
    [includeDeleted, scope, selection],
    {
      initialData,
      ...(options?.silentError
        ? { onError: () => {} }
        : { failureToastOptions: { title: "Failed to sync with OpenTodo" } }),
    },
  );

  const data =
    error instanceof ServerUpdateRequiredError ? undefined : snapshot;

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
      const { commit, rollback } = applyOptimisticCachedSnapshot(
        updater,
        cacheScope,
      );
      try {
        const result = await mutate(apiPromise, {
          optimisticUpdate: (prev) => (prev ? updater(prev) : prev),
          rollbackOnError: true,
          // One completion can release dependencies and the next step in a sequence.
          shouldRevalidateAfter: opts?.revalidateAfter ?? true,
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
    [mutate, cacheScope],
  );

  const partitioner = useMemo(() => {
    if (!data) return null;
    return new WorkspacePartitioner(data.workspaces, data.projects, data.tasks);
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
  };
}

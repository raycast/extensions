import { useCachedState } from "@raycast/utils";
import { useEffect, useMemo, useRef } from "react";
import { IssueScope, IssueState } from "../components/issues";
import { useMyIssues } from "../components/issues_my";
import { MRScope, MRState } from "../components/mr";
import { useMyMergeRequests } from "../components/mr_my";
import { useTodos } from "../components/todo/utils";
import { Issue, MergeRequest, Todo } from "../gitlabapi";

interface WidgetSnapshot {
  todos: Todo[];
  issues: Issue[];
  mergeRequests: MergeRequest[];
  fetchedAt: string;
}

function getLatestUpdatedAt(items: Array<{ updated_at?: string }>): string | undefined {
  return items.reduce(
    (latestUpdatedAt, item) =>
      item.updated_at && (!latestUpdatedAt || new Date(item.updated_at) > new Date(latestUpdatedAt))
        ? item.updated_at
        : latestUpdatedAt,
    undefined as string | undefined,
  );
}

export function useOpenWorkData(enabled = true) {
  const { todos, error, isLoading, performRefetch: refreshTodos } = useTodos(undefined, undefined, enabled);
  const {
    issues,
    error: issuesError,
    isLoading: issuesLoading,
    performRefetch: refreshIssues,
  } = useMyIssues(IssueScope.assigned_to_me, IssueState.opened, undefined, enabled);
  const {
    mrs,
    error: mergeRequestsError,
    isLoading: mergeRequestsLoading,
    performRefetch: refreshMergeRequests,
    pagination: mergeRequestsPagination,
  } = useMyMergeRequests(MRScope.created_by_me, MRState.opened, undefined, undefined, false, enabled);
  const [cachedSnapshot, setCachedSnapshot] = useCachedState<WidgetSnapshot | undefined>(
    "open-todos-widget-snapshot",
    undefined,
  );
  const hasTodoError = Boolean(error);
  const hasIssueError = Boolean(issuesError);
  const hasMergeRequestsError = Boolean(mergeRequestsError);
  const displayedTodos = hasTodoError && cachedSnapshot ? (cachedSnapshot.todos ?? []) : todos;
  const displayedIssues = hasIssueError && cachedSnapshot ? (cachedSnapshot.issues ?? []) : issues;
  const displayedMergeRequests = hasMergeRequestsError && cachedSnapshot ? (cachedSnapshot.mergeRequests ?? []) : mrs;
  const hasMoreMergeRequests = Boolean(mergeRequestsPagination?.hasMore);
  const isDataLoading =
    isLoading === undefined || isLoading || issuesLoading || mergeRequestsLoading || hasMoreMergeRequests;
  const wasLoading = useRef(true);

  useEffect(() => {
    if (!mergeRequestsLoading && hasMoreMergeRequests) {
      mergeRequestsPagination?.onLoadMore();
    }
  }, [hasMoreMergeRequests, mergeRequestsLoading, mergeRequestsPagination?.onLoadMore]);

  useEffect(() => {
    if (!isDataLoading && !error && !issuesError && !mergeRequestsError && wasLoading.current) {
      setCachedSnapshot({ todos, issues, mergeRequests: mrs, fetchedAt: new Date().toISOString() });
    }
    wasLoading.current = isDataLoading;
  }, [error, isDataLoading, issuesError, mergeRequestsError, setCachedSnapshot, issues, mrs, todos]);

  const refresh = () => {
    refreshTodos();
    refreshIssues();
    refreshMergeRequests();
  };

  return {
    todos: displayedTodos,
    issues: displayedIssues,
    mergeRequests: displayedMergeRequests,
    latestTodoUpdatedAt: useMemo(() => getLatestUpdatedAt(displayedTodos), [displayedTodos]),
    latestIssueUpdatedAt: useMemo(() => getLatestUpdatedAt(displayedIssues), [displayedIssues]),
    latestMergeRequestUpdatedAt: useMemo(() => getLatestUpdatedAt(displayedMergeRequests), [displayedMergeRequests]),
    fetchedAt: cachedSnapshot?.fetchedAt,
    isLoading: isDataLoading,
    error: error || issuesError || mergeRequestsError,
    hasTodoError,
    hasIssueError,
    hasMergeRequestsError,
    hasCachedSnapshot: Boolean(cachedSnapshot),
    refresh,
  };
}

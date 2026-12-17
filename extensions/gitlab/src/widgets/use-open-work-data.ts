import { useCachedState } from "@raycast/utils";
import { useEffect, useMemo } from "react";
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

export function useOpenWorkData() {
  const { todos, error, isLoading, performRefetch: refreshTodos } = useTodos();
  const {
    issues,
    error: issuesError,
    isLoading: issuesLoading,
    performRefetch: refreshIssues,
  } = useMyIssues(IssueScope.assigned_to_me, IssueState.opened);
  const {
    mrs,
    error: mergeRequestsError,
    isLoading: mergeRequestsLoading,
    performRefetch: refreshMergeRequests,
  } = useMyMergeRequests(MRScope.created_by_me, MRState.opened, undefined);
  const [cachedSnapshot, setCachedSnapshot] = useCachedState<WidgetSnapshot | undefined>(
    "open-todos-widget-snapshot",
    undefined,
  );
  const hasTodoError = Boolean(error);
  const hasIssueError = Boolean(issuesError);
  const hasMergeRequestsError = Boolean(mergeRequestsError);
  const displayedTodos = hasTodoError && cachedSnapshot ? cachedSnapshot.todos : todos;
  const displayedIssues = hasIssueError && cachedSnapshot ? cachedSnapshot.issues : issues;
  const displayedMergeRequests = hasMergeRequestsError && cachedSnapshot ? cachedSnapshot.mergeRequests : mrs;

  useEffect(() => {
    if (
      isLoading === false &&
      !issuesLoading &&
      !mergeRequestsLoading &&
      !error &&
      !issuesError &&
      !mergeRequestsError
    ) {
      setCachedSnapshot({ todos, issues, mergeRequests: mrs, fetchedAt: new Date().toISOString() });
    }
  }, [
    error,
    isLoading,
    issues,
    issuesError,
    issuesLoading,
    mergeRequestsError,
    mergeRequestsLoading,
    mrs,
    setCachedSnapshot,
    todos,
  ]);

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
    isLoading: isLoading === undefined || isLoading || issuesLoading || mergeRequestsLoading,
    error: error || issuesError || mergeRequestsError,
    hasTodoError,
    hasIssueError,
    hasMergeRequestsError,
    hasCachedSnapshot: Boolean(cachedSnapshot),
    refresh,
  };
}

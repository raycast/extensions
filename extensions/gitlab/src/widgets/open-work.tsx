import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useMemo } from "react";
import { useCachedState } from "@raycast/utils";
import { useTodos } from "../components/todo/utils";
import { IssueScope, IssueState } from "../components/issues";
import { useMyIssues } from "../components/issues_my";
import { useMyMergeRequests } from "../components/mr_my";
import { MRScope, MRState } from "../components/mr";
import { gitlab } from "../common";
import { formatDate } from "../utils";
import { GitLabIcons } from "../icons";
import { Issue, MergeRequest, Todo } from "../gitlabapi";

interface WidgetSnapshot {
  todos: Todo[];
  issues: Issue[];
  mergeRequests: MergeRequest[];
  fetchedAt: string;
}

function getGaugeTooltip(latestUpdatedAt: string | undefined, fetchedAt: string | undefined): string {
  return [
    latestUpdatedAt ? `Last updated ${formatDate(latestUpdatedAt)}` : "No recorded changes",
    fetchedAt ? `Last fetched ${formatDate(fetchedAt)}` : undefined,
  ]
    .filter(Boolean)
    .join("\n");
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

function TodosGaugeItem(props: { todoCount: number; latestUpdatedAt?: string; fetchedAt?: string; isStale?: boolean }) {
  return (
    <Widget.Gauges.Item
      id="todos"
      title="Todos"
      value={`${props.todoCount}`}
      subtitle="Todo"
      icon={{ source: GitLabIcons.todo, tintColor: Color.PrimaryText }}
      isStale={props.isStale}
      tooltip={getGaugeTooltip(props.latestUpdatedAt, props.fetchedAt)}
      actions={
        <ActionPanel>
          <Action
            title="Open Todos"
            onAction={() => launchCommand({ name: "todos", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}

function AssignedIssuesGaugeItem(props: {
  issueCount: number;
  latestUpdatedAt?: string;
  fetchedAt?: string;
  isStale?: boolean;
}) {
  return (
    <Widget.Gauges.Item
      id="assigned-issues"
      title="Assigned Issues"
      subtitle="Issues"
      value={`${props.issueCount}`}
      icon={{ source: GitLabIcons.issue, tintColor: Color.PrimaryText }}
      isStale={props.isStale}
      tooltip={getGaugeTooltip(props.latestUpdatedAt, props.fetchedAt)}
      actions={
        <ActionPanel>
          <Action
            title="Open Assigned Issues"
            onAction={() => launchCommand({ name: "issue_my", type: LaunchType.UserInitiated })}
          />
        </ActionPanel>
      }
    />
  );
}

function CreatedMergeRequestsGaugeItem(props: {
  mergeRequestCount: number;
  latestUpdatedAt?: string;
  fetchedAt?: string;
  isStale?: boolean;
}) {
  return (
    <Widget.Gauges.Item
      id="created-merge-requests"
      title="Created MRs"
      subtitle="MRs"
      value={`${props.mergeRequestCount}`}
      icon={{ source: GitLabIcons.merge_request, tintColor: Color.PrimaryText }}
      isStale={props.isStale}
      tooltip={getGaugeTooltip(props.latestUpdatedAt, props.fetchedAt)}
      actions={
        <ActionPanel>
          <Action
            title="Open Created Merge Requests"
            onAction={() =>
              launchCommand({
                name: "mr_my",
                type: LaunchType.UserInitiated,
                arguments: { scope: MRScope.created_by_me },
              })
            }
          />
        </ActionPanel>
      }
    />
  );
}

export default function OpenWorkWidget() {
  const { todos, error, isLoading, performRefetch: refresh } = useTodos();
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
  const fetchedAt = cachedSnapshot?.fetchedAt;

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

  const latestTodoUpdatedAt = useMemo(() => getLatestUpdatedAt(displayedTodos), [displayedTodos]);
  const latestIssueUpdatedAt = useMemo(() => getLatestUpdatedAt(displayedIssues), [displayedIssues]);
  const latestMergeRequestUpdatedAt = useMemo(
    () => getLatestUpdatedAt(displayedMergeRequests),
    [displayedMergeRequests],
  );

  return (
    <Widget.Gauges
      isLoading={isLoading === undefined || isLoading || issuesLoading || mergeRequestsLoading}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser url={gitlab.joinUrl("dashboard/todos")} title="Open Todos in Gitlab" />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={() => {
              refresh();
              refreshIssues();
              refreshMergeRequests();
            }}
          />
        </ActionPanel>
      }
    >
      {(hasTodoError || hasIssueError || hasMergeRequestsError) && !cachedSnapshot ? (
        <Widget.EmptyState title="Could not load data" subtitle={error || issuesError || mergeRequestsError} />
      ) : (
        <>
          <TodosGaugeItem
            todoCount={displayedTodos.length}
            latestUpdatedAt={latestTodoUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasTodoError}
          />
          <CreatedMergeRequestsGaugeItem
            mergeRequestCount={displayedMergeRequests.length}
            latestUpdatedAt={latestMergeRequestUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasMergeRequestsError}
          />
          <AssignedIssuesGaugeItem
            issueCount={displayedIssues.length}
            latestUpdatedAt={latestIssueUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasIssueError}
          />
        </>
      )}
    </Widget.Gauges>
  );
}

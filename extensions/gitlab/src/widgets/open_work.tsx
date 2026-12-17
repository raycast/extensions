import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { MRScope } from "../components/mr";
import { gitlab, hasStoredCredential } from "../common";
import { authorize } from "../oauth";
import { formatDate } from "../utils";
import { GitLabIcons } from "../icons";
import { useOpenWorkData } from "./use-open-work-data";

function getGaugeTooltip(latestUpdatedAt: string | undefined, fetchedAt: string | undefined): string {
  return [
    latestUpdatedAt ? `Last updated ${formatDate(latestUpdatedAt)}` : "No recorded changes",
    fetchedAt ? `Last fetched ${formatDate(fetchedAt)}` : undefined,
  ]
    .filter(Boolean)
    .join("\n");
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
  const {
    data: hasCredential,
    isLoading: credentialLoading,
    revalidate: recheckCredential,
  } = usePromise(hasStoredCredential);
  const {
    todos,
    issues,
    mergeRequests,
    latestTodoUpdatedAt,
    latestIssueUpdatedAt,
    latestMergeRequestUpdatedAt,
    fetchedAt,
    isLoading,
    error,
    hasTodoError,
    hasIssueError,
    hasMergeRequestsError,
    hasCachedSnapshot,
    refresh,
  } = useOpenWorkData(hasCredential === true);

  async function connectGitLab() {
    try {
      await authorize();
      recheckCredential();
    } catch (error) {
      await showFailureToast(error, { title: "Could not connect to GitLab" });
    }
  }
  const showAuthenticationState = hasCredential === false && !hasCachedSnapshot;
  const showErrorState = (hasTodoError || hasIssueError || hasMergeRequestsError) && !hasCachedSnapshot;

  return (
    <Widget.Gauges
      isLoading={credentialLoading || (hasCredential === true && isLoading)}
      actions={
        <ActionPanel>
          {hasCredential === false ? <Action title="Connect Gitlab" onAction={connectGitLab} /> : null}
          <Action.OpenInBrowser url={gitlab.joinUrl("dashboard/todos")} title="Open Todos in Gitlab" />
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            onAction={() => {
              refresh();
            }}
          />
        </ActionPanel>
      }
    >
      {showAuthenticationState ? (
        <Widget.EmptyState title="Connect GitLab to load open work" />
      ) : showErrorState ? (
        <Widget.EmptyState title="Could not load data" subtitle={error} />
      ) : (
        <>
          <TodosGaugeItem
            todoCount={todos.length}
            latestUpdatedAt={latestTodoUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasTodoError}
          />
          <CreatedMergeRequestsGaugeItem
            mergeRequestCount={mergeRequests.length}
            latestUpdatedAt={latestMergeRequestUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasMergeRequestsError}
          />
          <AssignedIssuesGaugeItem
            issueCount={issues.length}
            latestUpdatedAt={latestIssueUpdatedAt}
            fetchedAt={fetchedAt}
            isStale={hasIssueError}
          />
        </>
      )}
    </Widget.Gauges>
  );
}

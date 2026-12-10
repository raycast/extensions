import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { getCreatedIssues, getMyIssues } from "../api/getIssues";
import { linear } from "../api/linearClient";
import { getStatusIcon } from "../helpers/states";

import { authorizeWidget, signInWidget } from "./authorize-widget";
import { useWidgetData, WidgetSetupRequired } from "./use-widget-data";

type WidgetPreferences = {
  widgetIssueView?: "assigned" | "created";
  widgetIssueStatus?: "all" | "started" | "unstarted" | "backlog";
  widgetIssueSort?: "updated" | "priority";
};

export default function MyIssuesWidget() {
  const {
    widgetIssueView = "assigned",
    widgetIssueStatus = "all",
    widgetIssueSort = "updated",
  } = getPreferenceValues<WidgetPreferences>();
  const {
    data: issues,
    error,
    refresh,
    isLoading,
  } = useWidgetData(
    JSON.stringify(["linear-issues", widgetIssueView, widgetIssueStatus, widgetIssueSort]),
    async (signal) => {
      await authorizeWidget(linear, signal);
      const issues = await (widgetIssueView === "created" ? getCreatedIssues() : getMyIssues());
      return (issues ?? [])
        .filter((issue) => widgetIssueStatus === "all" || issue.state.type === widgetIssueStatus)
        .sort((a, b) =>
          widgetIssueSort === "priority"
            ? (a.priority || 5) - (b.priority || 5)
            : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        )
        .slice(0, 12)
        .map((issue) => ({
          id: issue.id,
          title: issue.title,
          identifier: issue.identifier,
          url: issue.url,
          state: { type: issue.state.type, color: issue.state.color, name: issue.state.name },
        }));
    },
    60_000,
  );
  const needsLogin = error instanceof WidgetSetupRequired;
  const actions = (
    <ActionPanel>
      <Action
        title={needsLogin ? "Log in" : "Open My Issues"}
        icon={needsLogin ? Icon.Person : Icon.List}
        onAction={async () => {
          if (!needsLogin)
            return launchCommand({
              name: widgetIssueView === "created" ? "created-issues" : "assigned-issues",
              type: LaunchType.UserInitiated,
            });
          try {
            await signInWidget(linear);
            await refresh();
          } catch (error) {
            await showFailureToast(error, { title: "Could not sign in" });
          }
        }}
      />
      <Action title="Refresh Issues" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
  return (
    <Widget.List isLoading={isLoading} actions={actions}>
      {needsLogin ? (
        <Widget.EmptyState title="Log into your account" subtitle="Sign in to Linear to see your issues." />
      ) : (
        <Widget.EmptyState title="My Issues" subtitle={error ? "Couldn't load. Try refreshing." : "Nothing here"} />
      )}
      {(issues ?? []).map((issue) => (
        <Widget.List.Item
          key={issue.id}
          id={issue.id}
          title={issue.title}
          subtitle={issue.identifier}
          icon={getStatusIcon(issue.state)}
          actions={
            <ActionPanel>
              <Action
                title="Open Issue"
                icon={Icon.Document}
                onAction={() =>
                  launchCommand({
                    name: widgetIssueView === "created" ? "created-issues" : "assigned-issues",
                    type: LaunchType.UserInitiated,
                    context: { widgetIssueId: issue.id },
                  })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

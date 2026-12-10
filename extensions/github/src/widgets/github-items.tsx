import { Action, ActionPanel, Icon, Color, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { getGitHubClient, githubOAuthService } from "../api/githubClient";

import { authorizeWidget, signInWidget } from "./authorize-widget";
import { useWidgetData, WidgetSetupRequired } from "./use-widget-data";

type WidgetPreferences = {
  widgetPullRequestView?: "authored" | "assigned" | "review";
  widgetIncludeDrafts?: boolean;
};

export function GitHubItemsWidget() {
  const preferences = getPreferenceValues<WidgetPreferences>();
  const view = preferences.widgetPullRequestView ?? "authored";
  const includeDrafts = preferences.widgetIncludeDrafts !== false;
  const title = "My Pull Requests";
  const command = "my-pull-requests";
  const {
    data: items,
    error,
    refresh,
    isLoading,
  } = useWidgetData(
    JSON.stringify(["github-items-v2", true, view, "open", includeDrafts]),
    async (signal) => {
      await authorizeWidget(githubOAuthService, signal);
      const { octokit } = getGitHubClient();
      const { data: viewer } = await octokit.rest.users.getAuthenticated({ request: { signal } });
      const qualifier = {
        assigned: "assignee",
        authored: "author",
        review: "review-requested",
      }[view];
      const query = ["is:pr", "is:open", `${qualifier}:${viewer.login}`, !includeDrafts ? "draft:false" : ""]
        .filter(Boolean)
        .join(" ");
      const { data } = await octokit.rest.search.issuesAndPullRequests({
        q: query,
        sort: "updated",
        order: "desc",
        per_page: 12,
        request: { signal },
      });
      return data.items.map((item) => ({
        id: String(item.id),
        nodeId: item.node_id,
        title: item.title,
        number: item.number,
        url: item.html_url,
        state: item.state,
      }));
    },
    60_000,
  );
  const needsLogin = error instanceof WidgetSetupRequired;
  const actions = (
    <ActionPanel>
      <Action
        title={needsLogin ? "Log in" : `Open ${title}`}
        icon={needsLogin ? Icon.Person : Icon.List}
        onAction={async () => {
          if (!needsLogin) return launchCommand({ name: command, type: LaunchType.UserInitiated });
          try {
            await signInWidget(githubOAuthService);
            await refresh();
          } catch (error) {
            await showFailureToast(error, { title: "Could not sign in" });
          }
        }}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
    </ActionPanel>
  );
  return (
    <Widget.List isLoading={isLoading} actions={actions}>
      {needsLogin ? (
        <Widget.EmptyState title="Log into your account" subtitle="Sign in to GitHub to see your pull requests." />
      ) : (
        <Widget.EmptyState title={title} subtitle={error ? "Couldn't load. Try refreshing." : "Nothing here"} />
      )}
      {(items ?? []).map((item) => (
        <Widget.List.Item
          key={item.id}
          id={item.id}
          title={item.title}
          subtitle={`#${item.number}`}
          icon={{
            source: "pull-request-open.svg",
            tintColor: item.state === "open" ? Color.Green : Color.Purple,
          }}
          actions={
            <ActionPanel>
              <Action
                title="Open Pull Request"
                icon="pull-request-open.svg"
                onAction={() =>
                  launchCommand({
                    name: command,
                    type: LaunchType.UserInitiated,
                    context: { widgetNodeId: item.nodeId },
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

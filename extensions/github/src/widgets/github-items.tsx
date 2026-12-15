import { Action, ActionPanel, Icon, Color, LaunchType, Widget, getPreferenceValues, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

import { getGitHubClient, githubOAuthService } from "../api/githubClient";
import { buildMyPullRequestsWidgetQuery } from "../helpers/repository-filter";

import { authorizeWidget, signInWidget, WidgetSetupRequired } from "./authorize-widget";

type PullRequestView = Preferences.Widgets.MyPullRequestsWidget["widgetPullRequestView"];

const title = "My Pull Requests";
const command = "my-pull-requests";

async function openMyPullRequests(context?: { widgetNodeId: string }) {
  try {
    await launchCommand({ name: command, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

export function GitHubItemsWidget() {
  // Repository Filter Mode and Repository List are extension preferences, included on the widget type.
  const { widgetPullRequestView, widgetIncludeDrafts, repositoryFilterMode, repositoryList } =
    getPreferenceValues<Preferences.Widgets.MyPullRequestsWidget>();
  const abortable = useRef<AbortController>(null);
  const {
    data: items,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    async (view: PullRequestView, includeDrafts: boolean, filterMode: string, repositories: string) => {
      const signal = abortable.current?.signal;
      await authorizeWidget(githubOAuthService, signal);
      const { octokit } = getGitHubClient();
      const { data: viewer } = await octokit.rest.users.getAuthenticated({ request: { signal } });
      const query = buildMyPullRequestsWidgetQuery({
        view,
        login: viewer.login,
        includeDrafts,
        filterMode,
        repositoryList: repositories,
      });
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
        state: item.state,
      }));
    },
    [widgetPullRequestView, widgetIncludeDrafts, repositoryFilterMode, repositoryList ?? ""],
    {
      abortable,
      keepPreviousData: true,
      // Widgets can't show a toast on their own, so the card shows the error instead.
      onError: () => {},
    },
  );

  // Raycast keeps the widget running while its card is visible, so refresh it while it's on screen.
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const needsLogin = error instanceof WidgetSetupRequired;
  const actions = (
    <ActionPanel>
      <Action
        title={needsLogin ? "Log in" : `Open ${title}`}
        icon={needsLogin ? Icon.Person : Icon.List}
        onAction={async () => {
          if (!needsLogin) return openMyPullRequests();
          try {
            await signInWidget(githubOAuthService);
            await revalidate();
          } catch (error) {
            await showFailureToast(error, { title: "Could not sign in" });
          }
        }}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );
  return (
    <Widget.List isLoading={isLoading} actions={actions}>
      {needsLogin ? (
        <Widget.EmptyState title="Log into your account" subtitle="Sign in to GitHub to see your pull requests." />
      ) : (
        <Widget.EmptyState title={title} subtitle={error ? "Couldn't load. Try refreshing." : "Nothing here"} />
      )}
      {/* After signing out, don't keep showing the previous account's pull requests. */}
      {(needsLogin ? [] : (items ?? [])).map((item) => (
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
                onAction={() => openMyPullRequests({ widgetNodeId: item.nodeId })}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

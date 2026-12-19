import { Action, ActionPanel, Icon, LaunchType, Widget, getPreferenceValues, launchCommand, open } from "@raycast/api";
import { showFailureToast, useCachedPromise, usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

import { getWidgetIssues } from "../api/getIssues";
import { linear } from "../api/linearClient";
import { getStatusIcon } from "../helpers/states";
import { openWidgetTarget } from "../helpers/widgetIssues";

import { authorizeWidget, getAccountKey, signInWidget, WidgetSetupRequired } from "./authorize-widget";

function openIssues(command: string, options?: { context?: { widgetIssueId: string }; fallbackUrl?: string }) {
  return openWidgetTarget(
    command,
    {
      context: options?.context,
      fallbackCommands: ["search-issues"],
      fallbackUrl: options?.fallbackUrl,
    },
    {
      launch: ({ name, context }) => launchCommand({ name, type: LaunchType.UserInitiated, context }),
      openUrl: open,
      notifyFailure: async (error, title) => {
        await showFailureToast(error, { title });
      },
    },
  );
}

export default function MyIssuesWidget() {
  const { widgetIssueView, widgetIssueStatus, widgetIssueSort } =
    getPreferenceValues<Preferences.Widgets.MyIssuesWidget>();
  const command = widgetIssueView === "created" ? "created-issues" : "assigned-issues";
  const abortable = useRef<AbortController>(null);
  const {
    data: account,
    isLoading: isLoadingAccount,
    revalidate: revalidateAccount,
  } = usePromise(() => getAccountKey(linear));
  const {
    data: issues,
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(
    // The account is only part of the cache key.
    async (
      options: Pick<Preferences.Widgets.MyIssuesWidget, "widgetIssueView" | "widgetIssueStatus" | "widgetIssueSort">,
      account: string,
    ) => {
      await authorizeWidget(linear, abortable.current?.signal);
      const issues = await getWidgetIssues(options, 12);
      return {
        account,
        issues: issues.map((issue) => ({
          id: issue.id,
          title: issue.title,
          identifier: issue.identifier,
          url: issue.url,
          state: { type: issue.state.type, color: issue.state.color, name: issue.state.name },
        })),
      };
    },
    [{ widgetIssueView, widgetIssueStatus, widgetIssueSort }, account ?? ""],
    {
      abortable,
      execute: account !== undefined,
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
  // Never show issues cached for a different account, such as before switching accounts.
  const visibleIssues = !issues || needsLogin || issues.account !== account ? [] : issues.issues;
  const actions = (
    <ActionPanel>
      <Action
        title={needsLogin ? "Log in" : "Open My Issues"}
        icon={needsLogin ? Icon.Person : Icon.List}
        onAction={async () => {
          if (!needsLogin) return openIssues(command);
          try {
            await signInWidget(linear);
            await revalidateAccount();
            await revalidate();
          } catch (error) {
            await showFailureToast(error, { title: "Could not sign in" });
          }
        }}
      />
      <Action title="Refresh Issues" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );
  return (
    <Widget.List isLoading={isLoadingAccount || isLoading} actions={actions}>
      {needsLogin ? (
        <Widget.EmptyState title="Log into your account" subtitle="Sign in to Linear to see your issues." />
      ) : (
        <Widget.EmptyState title="My Issues" subtitle={error ? "Couldn't load. Try refreshing." : "Nothing here"} />
      )}
      {visibleIssues.map((issue) => (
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
                onAction={() => openIssues(command, { context: { widgetIssueId: issue.id }, fallbackUrl: issue.url })}
              />
              {issue.url ? <Action.OpenInBrowser title="Open in Linear" url={issue.url} /> : null}
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

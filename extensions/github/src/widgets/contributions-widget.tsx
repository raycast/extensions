import { Action, ActionPanel, Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

import { getGitHubClient, githubOAuthService } from "../api/githubClient";
import {
  buildContributionChartData,
  ContributionTimeRange,
  ContributionWeekInput,
  parseDailyGoal,
  resolveContributionTarget,
  summarizeContributions,
} from "../helpers/contributions";

import { authorizeWidget, signInWidget, WidgetSetupRequired } from "./authorize-widget";

type ContributionCalendarResult = {
  requestedLogin: string;
  login: string;
  name: string | null;
  url: string;
  totalContributions: number;
  weeks: ContributionWeekInput[];
};

const REFRESH_INTERVAL_MS = 60_000;

function formatSummaryClipboard(
  login: string,
  rangeLabel: string,
  rangeTotal: number,
  totalContributions: number,
  currentStreak: number,
  longestStreak: number,
): string {
  return `@${login} GitHub contributions: ${rangeTotal.toLocaleString()} (${rangeLabel}), ${totalContributions.toLocaleString()} (1y), ${currentStreak}d current streak, ${longestStreak}d longest streak`;
}

export default function ContributionsWidget() {
  const { timeRange, dailyGoal, username } = getPreferenceValues<Preferences.Widgets.ContributionsWidget>();
  const target = resolveContributionTarget(username);
  const targetLogin = target.mode === "user" ? target.login : "";
  const abortable = useRef<AbortController>(null);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (login: string): Promise<ContributionCalendarResult> => {
      const signal = abortable.current?.signal;
      await authorizeWidget(githubOAuthService, signal);
      const { github } = getGitHubClient();

      const account = login
        ? (await github.getUserContributions({ login }, undefined, signal)).user
        : (await github.getViewerContributions(undefined, undefined, signal)).viewer;

      if (!account) {
        throw new Error(`GitHub user "${login}" was not found.`);
      }

      const calendar = account.contributionsCollection.contributionCalendar;
      return {
        requestedLogin: login,
        login: account.login,
        name: account.name,
        url: typeof account.url === "string" ? account.url : `https://github.com/${account.login}`,
        totalContributions: calendar.totalContributions,
        weeks: calendar.weeks,
      };
    },
    [targetLogin],
    {
      abortable,
      keepPreviousData: true,
      // Widgets cannot display a toast automatically on background refresh; EmptyState surfaces errors.
      onError: () => {},
    },
  );

  // Raycast keeps visible widgets mounted, so refresh on a 60s cadence while on screen.
  useEffect(() => {
    const timer = setInterval(revalidate, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const needsLogin = error instanceof WidgetSetupRequired;
  const calendarData = needsLogin || (data && data.requestedLogin !== targetLogin) ? undefined : data;

  const selectedRange = (timeRange || "90d") as ContributionTimeRange;
  const goal = parseDailyGoal(dailyGoal);
  const summary = calendarData ? summarizeContributions(calendarData.weeks) : undefined;
  const chart = calendarData
    ? buildContributionChartData(calendarData.weeks, {
        timeRange: selectedRange,
        dailyGoal: goal,
      })
    : undefined;

  const profileUrl = calendarData?.url ?? "https://github.com";

  const actions = (
    <ActionPanel>
      {needsLogin ? (
        <Action
          title="Log in"
          icon={Icon.Person}
          onAction={async () => {
            try {
              await signInWidget(githubOAuthService);
              await revalidate();
            } catch (authError) {
              await showFailureToast(authError, { title: "Could not sign in" });
            }
          }}
        />
      ) : calendarData ? (
        <Action.OpenInBrowser title="Open GitHub Profile" url={profileUrl} />
      ) : null}
      {calendarData && summary && chart ? (
        <Action.CopyToClipboard
          title="Copy Contribution Summary"
          content={formatSummaryClipboard(
            calendarData.login,
            chart.rangeLabel,
            chart.rangeTotal,
            calendarData.totalContributions,
            summary.currentStreak,
            summary.longestStreak,
          )}
        />
      ) : null}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  const accessories: Widget.Accessory[] =
    calendarData && summary && chart
      ? [
          {
            text: `${chart.rangeTotal.toLocaleString()} · ${chart.rangeLabel}`,
            tooltip: `${chart.rangeTotal.toLocaleString()} contributions in ${chart.rangeLabel} · ${calendarData.totalContributions.toLocaleString()} in past year · ${summary.activeDays} active days`,
          },
          {
            icon: {
              source: Icon.Bolt,
              tintColor: summary.currentStreak > 0 ? Color.Orange : Color.SecondaryText,
            },
            text: `${summary.currentStreak}d`,
            tooltip: `Current streak: ${summary.currentStreak} days · Longest streak: ${summary.longestStreak} days`,
          },
          ...(chart.referenceLine !== undefined
            ? [
                {
                  text: `goal ${chart.referenceLine.toLocaleString()}`,
                  tooltip: `${selectedRange === "1y" ? "Weekly" : "Daily"} goal: ${chart.referenceLine.toLocaleString()} contributions`,
                },
              ]
            : []),
        ]
      : [];

  return (
    <Widget.Charts isLoading={isLoading} actions={actions}>
      {needsLogin ? (
        <Widget.EmptyState title="Log into your account" subtitle="Sign in to GitHub to see your contributions." />
      ) : (
        <Widget.EmptyState
          title="GitHub Contributions"
          subtitle={error ? error.message || "Couldn't load. Try refreshing." : "No contribution activity found."}
        />
      )}
      {calendarData && chart?.hasData ? (
        <Widget.Charts.Item
          id={`contributions-${calendarData.login}-${chart.rangeLabel}`}
          title={target.mode === "user" ? `@${calendarData.login}` : "Contributions"}
          color={Color.Green}
          points={chart.points}
          start={chart.start}
          end={chart.end}
          min={0}
          max={chart.chartMax}
          referenceLine={chart.referenceLine}
          accessories={accessories}
        />
      ) : null}
    </Widget.Charts>
  );
}

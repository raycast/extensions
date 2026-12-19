import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  open,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect, useRef } from "react";

import { ContributionCalendarResult, fetchContributionCalendar } from "../api/contributions";
import { githubOAuthService } from "../api/githubClient";
import {
  buildContributionChartData,
  ContributionTimeRange,
  formatContributionSummaryText,
  parseDailyGoal,
  resolveContributionTarget,
  summarizeContributions,
} from "../helpers/contributions";

import { authorizeWidget, signInWidget, WidgetSetupRequired } from "./authorize-widget";

const REFRESH_INTERVAL_MS = 60_000;

async function openContributionGraph(username: string, fallbackUrl: string) {
  try {
    await launchCommand({
      name: "contribution-graph",
      type: LaunchType.UserInitiated,
      context: { username },
    });
  } catch {
    await open(fallbackUrl);
  }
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
      return fetchContributionCalendar(login, signal);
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

  const selectedRange = (timeRange || "1y") as ContributionTimeRange;
  const goal = parseDailyGoal(dailyGoal);
  const summary = calendarData ? summarizeContributions(calendarData.weeks) : undefined;
  const chart = calendarData
    ? buildContributionChartData(calendarData.weeks, {
        timeRange: selectedRange,
        dailyGoal: goal,
      })
    : undefined;

  const profileUrl = calendarData?.url ?? "https://github.com";
  const displayedRangeTotal =
    calendarData && selectedRange === "1y" ? calendarData.totalContributions : (chart?.rangeTotal ?? 0);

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
        <>
          <Action
            title="Open Contribution Graph"
            icon={Icon.AppWindowGrid3x3}
            onAction={() => openContributionGraph(targetLogin, profileUrl)}
          />
          <Action.OpenInBrowser title="Open GitHub Profile" url={profileUrl} />
        </>
      ) : null}
      {calendarData && summary && chart ? (
        <Action.CopyToClipboard
          title="Copy Contribution Summary"
          content={formatContributionSummaryText({
            login: calendarData.login,
            rangeLabel: chart.rangeLabel,
            rangeTotal: displayedRangeTotal,
            totalContributions: calendarData.totalContributions,
            currentStreak: summary.currentStreak,
            longestStreak: summary.longestStreak,
          })}
        />
      ) : null}
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  const accessories: Widget.Accessory[] =
    calendarData && summary && chart
      ? [
          {
            text: `${displayedRangeTotal.toLocaleString("en-US")} · ${chart.rangeLabel}`,
            tooltip: `${displayedRangeTotal.toLocaleString("en-US")} contributions in ${chart.rangeLabel} · ${calendarData.totalContributions.toLocaleString("en-US")} in past year`,
          },
          {
            icon: {
              source: Icon.Calendar,
              tintColor: Color.Green,
            },
            text: `${summary.activeDays} active`,
            tooltip: `${summary.activeDays} active ${summary.activeDays === 1 ? "day" : "days"} in past year`,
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
                  text: `goal ${chart.referenceLine.toLocaleString("en-US")}`,
                  tooltip: `${selectedRange === "1y" ? "Weekly" : "Daily"} goal: ${chart.referenceLine.toLocaleString("en-US")} contributions`,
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
          title={
            target.mode === "user"
              ? `@${calendarData.login}`
              : selectedRange === "1y"
                ? "1y Contributions"
                : "Contributions"
          }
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

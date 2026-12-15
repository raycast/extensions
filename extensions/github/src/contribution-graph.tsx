import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  LaunchProps,
  environment,
  getPreferenceValues,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useRef } from "react";

import { fetchContributionCalendar } from "./api/contributions";
import { generateContributionSVG } from "./helpers/contribution-graph-svg";
import {
  formatContributionSummaryText,
  resolveContributionTarget,
  summarizeContributions,
} from "./helpers/contributions";
import { withGitHubClient } from "./helpers/withGithubClient";

type ContributionGraphLaunchProps = LaunchProps<{
  arguments: Arguments.ContributionGraph;
  launchContext?: { username?: string };
}>;

function formatDayCount(count: number): string {
  return `${count} ${count === 1 ? "day" : "days"}`;
}

function ContributionGraphCommand(props: ContributionGraphLaunchProps) {
  const { username: preferenceUsername } = getPreferenceValues<Preferences.ContributionGraph>();
  const rawTarget =
    props.arguments.username ||
    (props.launchContext && "username" in props.launchContext ? props.launchContext.username : preferenceUsername);
  const target = resolveContributionTarget(rawTarget);
  const targetLogin = target.mode === "user" ? target.login : "";
  const abortable = useRef<AbortController>(null);

  const { data, error, isLoading, revalidate } = useCachedPromise(
    async (login: string) => {
      return fetchContributionCalendar(login, abortable.current?.signal);
    },
    [targetLogin],
    {
      abortable,
      keepPreviousData: true,
    },
  );

  const calendarData = data && data.requestedLogin === targetLogin ? data : undefined;
  const stats = calendarData ? summarizeContributions(calendarData.weeks) : undefined;
  const profileUrl = calendarData?.url ?? (targetLogin ? `https://github.com/${targetLogin}` : "https://github.com");

  const markdown = (() => {
    if (error && !calendarData) {
      return `# Contribution Graph\n\nCould not load contribution activity: ${error.message}`;
    }
    if (!calendarData || !stats) {
      return isLoading
        ? "# Contribution Graph\n\nLoading 52-week contribution heatmap…"
        : "# Contribution Graph\n\nNo contribution calendar data is available.";
    }

    const heading = calendarData.name ? `# ${calendarData.name} (@${calendarData.login})` : `# @${calendarData.login}`;

    if (calendarData.weeks.length === 0) {
      return `${heading}\n\nNo contribution calendar weeks were returned for this account.`;
    }

    const heatmapUri = generateContributionSVG(calendarData.weeks, {
      stats,
      appearance: environment.appearance,
      totalContributions: calendarData.totalContributions,
    });

    return `${heading}\n\n<img alt="Contribution Heatmap" src="${heatmapUri}" width="650" />`;
  })();

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={calendarData ? `@${calendarData.login} · Contribution Graph` : "Contribution Graph"}
      markdown={markdown}
      metadata={
        calendarData && stats ? (
          <Detail.Metadata>
            <Detail.Metadata.Link title="Profile" target={profileUrl} text={`@${calendarData.login}`} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label
              title="Total (Past Year)"
              text={calendarData.totalContributions.toLocaleString("en-US")}
            />
            <Detail.Metadata.Label title="Last 30 Days" text={stats.last30Days.toLocaleString("en-US")} />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Label title="Current Streak" text={formatDayCount(stats.currentStreak)} />
            <Detail.Metadata.Label title="Longest Streak" text={formatDayCount(stats.longestStreak)} />
            <Detail.Metadata.Label title="Active Days" text={formatDayCount(stats.activeDays)} />
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open GitHub Profile" url={profileUrl} />
          {calendarData && stats ? (
            <Action.CopyToClipboard
              title="Copy Contribution Summary"
              content={formatContributionSummaryText({
                login: calendarData.login,
                rangeLabel: "1y",
                rangeTotal: calendarData.totalContributions,
                totalContributions: calendarData.totalContributions,
                currentStreak: stats.currentStreak,
                longestStreak: stats.longestStreak,
              })}
            />
          ) : null}
          <Action
            title="Refresh"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}

export default withGitHubClient(ContributionGraphCommand);

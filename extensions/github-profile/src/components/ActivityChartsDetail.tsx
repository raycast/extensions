import { Action, ActionPanel, Detail, Icon, environment } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchContributionData, fetchUserRepositories } from "../api/github";
import { formatActivityCharts } from "./ActivityCharts";

export interface ActivityChartsDetailProps {
  username: string;
  displayName?: string;
}

export function ActivityChartsDetail({ username, displayName }: ActivityChartsDetailProps) {
  const {
    data: repositories,
    isLoading: isReposLoading,
    error: reposError,
    revalidate: revalidateRepositories,
  } = useCachedPromise(fetchUserRepositories, [username], { execute: Boolean(username) });

  const {
    data: contributions,
    isLoading: isContributionsLoading,
    error: contributionsError,
    revalidate: revalidateContributions,
  } = useCachedPromise(fetchContributionData, [username], { execute: Boolean(username) });

  const label = displayName || username;

  return (
    <Detail
      navigationTitle={`${label}'s Public Activity`}
      isLoading={isReposLoading || isContributionsLoading}
      markdown={formatActivityCharts({
        username: label,
        weeks: contributions?.contributionCalendar.weeks,
        repositories,
        appearance: environment.appearance,
        isContributionsLoading,
        contributionsError,
        isReposLoading,
        reposError,
      })}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Activity"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={async () => {
              await Promise.all([revalidateRepositories(), revalidateContributions()]);
            }}
          />
        </ActionPanel>
      }
    />
  );
}

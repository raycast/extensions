import { getPreferenceValues, List, LaunchProps } from "@raycast/api";
import { useCachedState } from "@raycast/utils";
import { useState } from "react";

import PullRequestListEmptyView from "./components/PullRequestListEmptyView";
import PullRequestListItem from "./components/PullRequestListItem";
import RepositoriesDropdown from "./components/RepositoryDropdown";
import WidgetItemDetail from "./components/WidgetItemDetail";
import { PR_DEFAULT_SORT_QUERY } from "./helpers/pull-request";
import { withGitHubClient } from "./helpers/withGithubClient";
import { SectionType, useMyPullRequests } from "./hooks/useMyPullRequests";
import { useViewer } from "./hooks/useViewer";

function MyPullRequests() {
  const viewer = useViewer();
  const [selectedRepository, setSelectedRepository] = useState<string | null>(null);
  const [sortQuery, setSortQuery] = useCachedState<string>("sort-query", PR_DEFAULT_SORT_QUERY, {
    cacheNamespace: "github-my-pr",
  });
  const {
    includeAssigned,
    includeMentioned,
    includeReviewed,
    includeReviewRequests,
    includeRecentlyClosed,
    includeDrafts,
    repositoryFilterMode,
    repositoryList,
  } = getPreferenceValues<Preferences.MyPullRequests>();
  const {
    data: sections,
    isLoading,
    mutate: mutateList,
  } = useMyPullRequests({
    repository: selectedRepository,
    sortQuery,
    includeAssigned,
    includeMentioned,
    includeRecentlyClosed,
    includeDrafts,
    includeReviewRequests,
    includeReviewed,
    filterMode: repositoryFilterMode,
    repositoryList: repositoryList?.split(",").map((r) => r.trim()) || [],
  });

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter by title, number, or assignee"
      searchBarAccessory={<RepositoriesDropdown setSelectedRepository={setSelectedRepository} />}
    >
      {sections.map((section) => {
        return (
          <List.Section key={section.type} title={section.type} subtitle={section.subtitle}>
            {section.pullRequests?.map((pullRequest) => {
              return (
                <PullRequestListItem
                  key={pullRequest.id}
                  showAuthor={section.type !== SectionType.Open}
                  {...{ pullRequest, viewer, mutateList, sortQuery, setSortQuery }}
                />
              );
            })}
          </List.Section>
        );
      })}

      <PullRequestListEmptyView />
    </List>
  );
}

function Command({ launchContext }: LaunchProps<{ launchContext: { widgetNodeId?: string } }>) {
  return launchContext?.widgetNodeId ? (
    <WidgetItemDetail nodeId={launchContext.widgetNodeId} pullRequest />
  ) : (
    <MyPullRequests />
  );
}

export default withGitHubClient(Command);

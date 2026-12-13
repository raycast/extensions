import { Action, ActionPanel, Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { getGitHubClient } from "../api/githubClient";

import IssueDetail from "./IssueDetail";
import PullRequestDetail from "./PullRequestDetail";

export default function WidgetItemDetail({ nodeId, pullRequest = false }: { nodeId: string; pullRequest?: boolean }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (id: string, isPullRequest: boolean) => {
      const { github } = getGitHubClient();
      const { node } = await github.widgetItem({ nodeId: id });
      if (isPullRequest && node?.__typename === "PullRequest") return { pullRequest: node };
      if (!isPullRequest && node?.__typename === "Issue") return { issue: node };
      throw new Error(isPullRequest ? "Pull request unavailable" : "Issue unavailable");
    },
    [nodeId, pullRequest],
  );

  if (data?.pullRequest) return <PullRequestDetail initialPullRequest={data.pullRequest} isRoot />;
  if (data?.issue) return <IssueDetail initialIssue={data.issue} isRoot />;
  return (
    <Detail
      isLoading={isLoading}
      markdown={error ? "# Couldn't Load Item\n\nTry again to open this item." : ""}
      actions={
        error ? (
          <ActionPanel>
            <Action title="Retry" onAction={() => revalidate()} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

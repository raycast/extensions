import { Action, ActionPanel, Detail } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { getIssueDetail } from "../api/getIssues";
import useMe from "../hooks/useMe";
import usePriorities from "../hooks/usePriorities";

import IssueDetail from "./IssueDetail";

export default function WidgetIssueDetail({ issueId }: { issueId: string }) {
  const { data: issue, isLoading, error, revalidate } = useCachedPromise(getIssueDetail, [issueId]);
  const { me } = useMe();
  const { priorities } = usePriorities();

  if (issue) return <IssueDetail issue={issue} me={me} priorities={priorities} />;
  return (
    <Detail
      isLoading={isLoading}
      markdown={error ? "# Couldn't Load Issue\n\nTry again to open this issue." : ""}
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

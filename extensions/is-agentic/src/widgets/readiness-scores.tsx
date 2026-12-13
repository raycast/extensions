import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";

import { getHistory, type HistoryEntry } from "../lib/history";

function scoreColor(score: number | null): Color {
  if (score === null) return Color.SecondaryText;
  return score >= 80 ? Color.Green : score >= 50 ? Color.Yellow : Color.Red;
}

function issues(entry: HistoryEntry): string {
  return `${entry.issueCount} issue${entry.issueCount === 1 ? "" : "s"}`;
}

export default function ReadinessScores() {
  const {
    data: history = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(getHistory, [], {
    onError: () => undefined,
  });

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action
            title="View Report History"
            icon={Icon.Clock}
            onAction={() => launchCommand({ name: "view-history", type: LaunchType.UserInitiated })}
          />
          <Action
            title="Check Agent Readiness"
            icon={Icon.MagnifyingGlass}
            onAction={() => launchCommand({ name: "check-is-agentic", type: LaunchType.UserInitiated })}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {history.slice(0, 12).map((entry) => (
        <Widget.List.Item
          key={entry.target}
          id={entry.target}
          title={entry.displayTarget}
          icon={{
            value: { source: Icon.CircleFilled, tintColor: scoreColor(entry.score) },
            tooltip: entry.scoreLabel,
          }}
          accessories={[
            {
              text: entry.score === null ? "No score" : `${entry.score}/100`,
              tooltip: `${issues(entry)}, scanned ${new Date(entry.scannedAt).toLocaleDateString()}`,
            },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser title="Open Full Report" url={entry.reportUrl} />
              <Action.CopyToClipboard title="Copy Report URL" content={entry.reportUrl} />
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={error ? "Couldn’t Load Reports" : "No reports yet"}
        subtitle={error ? error.message : "Websites you check appear here with their scores"}
      />
    </Widget.List>
  );
}

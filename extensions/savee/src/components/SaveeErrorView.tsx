import { Action, ActionPanel, Grid, Icon, openExtensionPreferences } from "@raycast/api";
import { describeError } from "../errors";

export function SaveeErrorView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, message, needsPreferences } = describeError(error);

  return (
    <Grid.EmptyView
      icon={Icon.ExclamationMark}
      title={title}
      description={message}
      actions={
        <ActionPanel>
          {needsPreferences ? <Action title="Open Preferences" onAction={openExtensionPreferences} /> : null}
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}

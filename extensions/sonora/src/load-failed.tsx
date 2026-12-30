import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { fixFor, messageOf } from "./sonora";

/** What an empty list says when it couldn't load, so that doesn't look like there's nothing to show. */
export function LoadFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const fix = fixFor(error);
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title={messageOf(error)}
      actions={
        <ActionPanel>
          {fix && <Action title={fix.title} icon={Icon.AppWindow} onAction={fix.onAction} />}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}

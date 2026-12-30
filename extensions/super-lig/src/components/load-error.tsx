import { Action, ActionPanel, Icon, List } from "@raycast/api";

/** What a list shows when its data failed to load, so an ESPN outage doesn't pass for an empty league. */
export function LoadErrorView({ title, error, onRetry }: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}

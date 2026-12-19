import { Action, ActionPanel, Icon, List } from "@raycast/api";

export function ErrorEmptyView({ title, error, onRetry }: { title: string; error: Error; onRetry?: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title={title}
      description={error.message || "An unexpected error occurred."}
      actions={
        onRetry ? (
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

import { Action, ActionPanel, Icon, List } from "@raycast/api";

/** Empty state for a list whose first load failed, so a failure never looks like an empty account. */
export function LoadFailedEmptyView({
  title,
  error,
  onRetry,
}: {
  title: string;
  error: Error;
  onRetry: () => void;
}) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={title}
      description={error.message}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            onAction={onRetry}
          />
        </ActionPanel>
      }
    />
  );
}

import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";

/**
 * Shown instead of a list whose data couldn't be loaded, so a failure (e.g. a file that can't be
 * read) never looks like an empty or problem-free result.
 */
export function LoadErrorList({
  error,
  title = "Couldn't Load This",
  navigationTitle,
  onRetry,
}: {
  error: Error;
  title?: string;
  navigationTitle?: string;
  onRetry: () => void;
}) {
  return (
    <List navigationTitle={navigationTitle}>
      <List.EmptyView
        icon={{ source: Icon.ExclamationMark, tintColor: Color.Red }}
        title={title}
        description={error.message}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
          </ActionPanel>
        }
      />
    </List>
  );
}

import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";

/**
 * Shown instead of a list whose data couldn't be loaded, so a failure (e.g. a file that can't be
 * read) never looks like an empty or problem-free result. Cached data from an earlier load isn't
 * shown either, since it may no longer match the files.
 */
export function LoadErrorList({
  error,
  title = "Couldn't Load This",
  navigationTitle,
  isLoading,
  onRetry,
}: {
  error: Error;
  /** True while a retry runs. */
  isLoading?: boolean;
  title?: string;
  navigationTitle?: string;
  onRetry: () => void;
}) {
  return (
    <List navigationTitle={navigationTitle} isLoading={isLoading}>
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

import { Action, ActionPanel, Icon, List } from "@raycast/api";

/** Shown instead of "No results" when a list couldn't load. */
export function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Couldn't reach Mollie"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.RotateClockwise} onAction={onRetry} />
        </ActionPanel>
      }
    />
  );
}

import { Action, ActionPanel, Icon, List, openExtensionPreferences } from "@raycast/api";

/** Empty state for a failed load: says what went wrong and offers a retry or the preferences. */
export function LoadErrorView(props: { error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Couldn't load tasks"
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

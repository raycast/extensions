import { Action, ActionPanel, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";

/** Full-screen failure state for a list, with a retry and a way to fix the connection settings. */
export function ErrorView(props: { title: string; error: Error; onRetry: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title={props.title}
      description={props.error.message}
      actions={
        <ActionPanel>
          <Action
            title="Try Again"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={props.onRetry}
          />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

import { Action, ActionPanel, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";

/** Actions offered when the API cannot be reached or rejects the token. */
export function ErrorActions(props: { onRetry: () => void }) {
  return (
    <ActionPanel>
      <Action
        title="Retry"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={props.onRetry}
      />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

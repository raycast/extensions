import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";

export function LoadErrorActions({ onRetry }: { onRetry: () => void }) {
  return (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={onRetry} />
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

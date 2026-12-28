import { Action, ActionPanel, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { SignOutSection } from "./LinkActions";

/** Actions for a view that could not load: try again, or fix the API key. */
export function LoadErrorActions({ onRetry }: { onRetry: () => void }) {
  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action
          title="Try Again"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={onRetry}
        />
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      </ActionPanel.Section>
      <SignOutSection />
    </ActionPanel>
  );
}

import { Action, ActionPanel, Icon, openExtensionPreferences } from "@raycast/api";

// For an error screen caused by ift: most come down to the ift Path preference, so offer it right there.
// `onRetry` is for failures that can pass on their own, such as the app not running yet.
export function IftErrorActions({ onRetry }: { onRetry?: () => void }) {
  return (
    <ActionPanel>
      {onRetry && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />}
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

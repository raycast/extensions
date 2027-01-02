import { Action, ActionPanel, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { AutomatioError, KEYS_URL } from "./client";

/** What to do about a failed call: try again, change the key, or open the page that fixes it. */
export function ErrorActions({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const isAboutKey = error instanceof AutomatioError && error.isAboutKey;
  const fixUrl = error instanceof AutomatioError ? (error.fixUrl ?? (isAboutKey ? KEYS_URL : undefined)) : undefined;
  const preferences = (
    <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={() => openExtensionPreferences()} />
  );
  return (
    <ActionPanel>
      {isAboutKey && preferences}
      <Action
        title="Try Again"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRetry}
      />
      {fixUrl && <Action.OpenInBrowser title="Open Automatio Settings" url={fixUrl} />}
      {!isAboutKey && preferences}
    </ActionPanel>
  );
}

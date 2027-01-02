import { Action, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { isKeyRefused } from "../lib/show-error";

/** For a screen that couldn't load: change the API key when that is it, or load it again. */
export function RetryActions({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <>
      {isKeyRefused(error) && <Action icon={Icon.Key} onAction={openExtensionPreferences} title="Change API Key" />}
      <Action
        icon={Icon.ArrowClockwise}
        onAction={onRetry}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        title="Try Again"
      />
    </>
  );
}

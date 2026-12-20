import { Action, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { BrightDataError } from "../lib/brightdata";

/** Actions for a failed request: retry it, and open the preferences first when the API key was rejected. */
export function ErrorActions({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <>
      {error instanceof BrightDataError && error.status === 401 ? (
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      ) : null}
      <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onRetry} />
    </>
  );
}

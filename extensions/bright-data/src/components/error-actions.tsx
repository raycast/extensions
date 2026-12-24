import { Action, Icon, Keyboard, openExtensionPreferences } from "@raycast/api";
import { BrightDataError, ZoneSetupError } from "../lib/brightdata";

/** Actions for a failed request: retry it, and open the preferences first when the API key or a zone needs fixing. */
export function ErrorActions({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const fixInPreferences =
    error instanceof ZoneSetupError || (error instanceof BrightDataError && error.status === 401);
  return (
    <>
      {fixInPreferences ? (
        <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
      ) : null}
      <Action title="Retry" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onRetry} />
    </>
  );
}

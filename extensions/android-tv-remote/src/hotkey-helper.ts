import { Toast, getPreferenceValues, showHUD, showToast } from "@raycast/api";
import { ExtensionPreferences, dispatchQuickRemoteAction } from "./core/router";
import { RemoteActionName } from "./protocols/remote-v2/keycodes";

/**
 * Shared runner for `no-view` global hotkey commands.
 * Awaits full socket/IPC flush BEFORE calling `showHUD` so Raycast never tears down the worker mid-flight.
 */
export async function runHotkeyAction(action: RemoteActionName, hudLabel: string): Promise<void> {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  try {
    const { tv } = await dispatchQuickRemoteAction(action);
    if (prefs.showKeyHud !== false) {
      await showHUD(`${tv.name}: ${hudLabel}`);
    }
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: `TV ${hudLabel} failed`,
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

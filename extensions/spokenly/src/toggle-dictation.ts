import { closeMainWindow, getPreferenceValues } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { loadModes } from "./lib/modes";
import { recordingURL, simulateShortcut, startFromRaycast } from "./lib/urls";

export default async function main() {
  const { useShortcutFallback } = getPreferenceValues<Preferences>();

  try {
    if (useShortcutFallback) {
      const modes = await loadModes().catch(() => []);
      const shortcut = modes.find((mode) => mode.main)?.shortcut;
      if (shortcut) {
        await closeMainWindow();
        try {
          await simulateShortcut(shortcut);
          return;
        } catch {
          // The shortcut can fail when Raycast lacks System Events access.
        }
      }
    }
    await startFromRaycast(recordingURL("toggle"));
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not toggle Spokenly dictation",
    });
  }
}

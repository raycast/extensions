import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { muteAllPlayingTabs } from "./actions";
import { getApplicationName } from "./utils/appUtils";
import { geNotInstalledMessage } from "./utils/messageUtils";

export default async function Command() {
  try {
    const res = await muteAllPlayingTabs();
    const uncheckedNote =
      res.uncheckedMinimizedWindows > 0
        ? ` (${res.uncheckedMinimizedWindows} minimized ${res.uncheckedMinimizedWindows === 1 ? "window" : "windows"} couldn't be checked)`
        : "";

    if (res.mutedCount === 0) {
      await showHUD(`No Edge tabs playing audio${uncheckedNote}`);
    } else if (res.mutedCount === 1) {
      await showHUD(`Muted: ${res.titles[0] || "1 Edge tab"}${uncheckedNote}`);
    } else {
      await showHUD(`Muted ${res.mutedCount} playing Edge tabs${uncheckedNote}`);
    }
  } catch (error: unknown) {
    if (error instanceof Error && error.message === geNotInstalledMessage()) {
      await showFailureToast(new Error(`${getApplicationName()} browser is not installed`), {
        title: "Couldn't mute playing tabs",
      });
    } else {
      await showFailureToast(error, { title: "Couldn't mute playing tabs" });
    }
  }
}

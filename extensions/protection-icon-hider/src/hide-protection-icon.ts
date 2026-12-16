import { environment, LaunchType, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { keepHiding, PROTECTION_SETTINGS_URL, startHiding } from "./lib/hider";

export default async function Command() {
  // Every minute in the background: bring the hider back if it isn't running.
  if (environment.launchType === LaunchType.Background) {
    try {
      await keepHiding();
    } catch (error) {
      console.error("Could not restart the hider", error);
    }
    return;
  }

  try {
    const info = await startHiding();
    if (!info.trusted) {
      await open(PROTECTION_SETTINGS_URL);
      await showHUD("Turn on Raycast in System & App Protection Override to hide the icon");
    } else if (!info.showsProtectionIcon) {
      await showHUD(`Ready: macOS ${info.macOSVersion} doesn't show the protection icon yet`);
    } else {
      await showHUD("Protection icon hidden");
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not hide the protection icon" });
  }
}

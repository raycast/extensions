import { open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { isHidingEnabled, PROTECTION_SETTINGS_URL, readHiderInfo, startHiding, stopHiding } from "./lib/hider";

export default async function Command() {
  try {
    const hiding = (await isHidingEnabled()) || (await readHiderInfo()).running;
    if (hiding) {
      await stopHiding();
      await showHUD("Protection icon shown");
      return;
    }
    const info = await startHiding();
    if (info.trusted) {
      await showHUD("Protection icon hidden");
    } else {
      await open(PROTECTION_SETTINGS_URL);
      await showHUD("Turn on Raycast in System & App Protection Override to hide the icon");
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle the protection icon" });
  }
}

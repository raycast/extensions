import { environment, LaunchType, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { describeHideOutcome, keepHiding, PROTECTION_SETTINGS_URL, startHiding } from "./lib/hider";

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
    const outcome = describeHideOutcome(await startHiding());
    if (outcome.needsSettings) await open(PROTECTION_SETTINGS_URL);
    await showHUD(outcome.message);
  } catch (error) {
    await showFailureToast(error, { title: "Could not hide the protection icon" });
  }
}

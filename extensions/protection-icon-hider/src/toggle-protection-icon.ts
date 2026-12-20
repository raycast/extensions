import { open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  describeHideOutcome,
  isHidingEnabled,
  PROTECTION_SETTINGS_URL,
  readHiderInfo,
  startHiding,
  stopHiding,
} from "./lib/hider";

export default async function Command() {
  try {
    const hiding = (await isHidingEnabled()) || (await readHiderInfo()).running;
    if (hiding) {
      const info = await stopHiding();
      if (info.running) throw new Error("The hider is still running.");
      await showHUD("Protection icon shown");
      return;
    }
    const outcome = describeHideOutcome(await startHiding());
    if (outcome.needsSettings) await open(PROTECTION_SETTINGS_URL);
    await showHUD(outcome.message);
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle the protection icon" });
  }
}

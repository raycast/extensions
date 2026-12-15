import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

/** Run a Motion Cues change and show the confirmed state. */
export async function report(change: () => Promise<boolean>): Promise<void> {
  try {
    const on = await change();
    await showHUD(on ? "Motion Cues On" : "Motion Cues Off");
  } catch (error) {
    await showFailureToast(error, { title: "Could not change Motion Cues" });
  }
}

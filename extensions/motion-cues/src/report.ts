import { showHUD, showToast, Toast } from "@raycast/api";

/** Run a Motion Cues change and show the confirmed state. */
export async function report(change: () => Promise<boolean>): Promise<void> {
  try {
    const on = await change();
    await showHUD(on ? "Motion Cues On" : "Motion Cues Off");
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not change Motion Cues",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

import { closeMainWindow, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { captureRegion } from "swift:../swift/contrast-picker";
import { openResult } from "./lib/launch";
import { detectPair, parseHistogram } from "./lib/region";

/**
 * Drag a box around some text. The command finds the text color and the background in the box
 * and opens the contrast result. One action instead of two picks.
 */
export default async function Command() {
  await closeMainWindow({ clearRootSearch: true });
  try {
    await showHUD("Drag a box around the text · Esc to cancel");
    const json = await captureRegion();
    if (!json) {
      await showHUD("Region check cancelled");
      return;
    }
    const pair = detectPair(parseHistogram(json) ?? { width: 0, height: 0, total: 0, buckets: [] });
    if (!pair) {
      await showHUD("No text found. Drag a box that holds text and its background.");
      return;
    }
    await openResult({ foreground: pair.foreground, background: pair.background });
  } catch (error) {
    await showFailureToast(error, { title: "Could not check the region" });
  }
}

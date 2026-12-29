import { Clipboard, showHUD } from "@raycast/api";
import { getCaptures } from "./history";
import { showError, showFailure } from "./utils";

export default async function Command() {
  try {
    const latest = (await getCaptures())[0];

    if (!latest) {
      return await showFailure("No captures found", "Take a capture with CleanShot X first");
    }

    await Clipboard.copy({ file: latest.path });
    await showHUD("Copied Last Capture");
  } catch (error) {
    await showError("Could not copy capture", error);
  }
}

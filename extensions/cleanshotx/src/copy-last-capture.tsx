import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getCaptures } from "./history";

export default async function Command() {
  try {
    const latest = (await getCaptures())[0];

    if (!latest) {
      return await showToast({
        style: Toast.Style.Failure,
        title: "No captures found",
        message: "Take a capture with CleanShot X first",
      });
    }

    await Clipboard.copy({ file: latest.path });
    await showHUD("Copied Last Capture");
  } catch (error) {
    await showFailureToast(error, { title: "Could not copy capture" });
  }
}

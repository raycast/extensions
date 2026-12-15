import { Clipboard, showHUD, showToast, Toast } from "@raycast/api";
import { getCaptures } from "./history";
import { getErrorMessage } from "./utils";

export default async function Command() {
  const captures = await getCaptures();
  const latest = captures[0];

  if (!latest) {
    return showToast({
      style: Toast.Style.Failure,
      title: "No captures found",
      message: "Take a capture with CleanShot X first",
    });
  }

  try {
    await Clipboard.copy({ file: latest.path });
    await showHUD("Copied Last Capture");
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not copy capture", message: getErrorMessage(error) });
  }
}

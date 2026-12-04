import { Toast, showHUD, showToast } from "@raycast/api";
import { triggerUPicRoute } from "./upic";

export default async function Command() {
  try {
    await triggerUPicRoute("upic://upload-clipboard");
    await showHUD("Uploading clipboard with uPic…");
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unable to trigger uPic",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

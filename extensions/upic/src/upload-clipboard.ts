import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { triggerUPicRoute } from "./upic";

export default async function Command() {
  try {
    await triggerUPicRoute("upic://upload-clipboard");
    await showHUD("Uploading clipboard with uPic…");
  } catch (err) {
    await showFailureToast(err, { title: "Unable to trigger uPic" });
  }
}

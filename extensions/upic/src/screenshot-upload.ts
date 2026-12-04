import { Toast, closeMainWindow, showToast } from "@raycast/api";
import { triggerUPicRoute } from "./upic";

export default async function Command() {
  try {
    await closeMainWindow();
    await triggerUPicRoute("upic://screenshot");
  } catch (err) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Unable to start uPic screenshot",
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { triggerUPicRoute } from "./upic";

export default async function Command() {
  try {
    await closeMainWindow();
    await triggerUPicRoute("upic://screenshot");
  } catch (err) {
    await showFailureToast(err, { title: "Unable to start uPic screenshot" });
  }
}

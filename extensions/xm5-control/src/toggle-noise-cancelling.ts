import { showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleNoiseCancelling } from "swift:../swift";

export default async function Command() {
  await showToast({ style: Toast.Style.Animated, title: "Switching noise control" });
  try {
    const mode = await toggleNoiseCancelling();
    await showHUD(mode === "nc" ? "Noise Cancelling" : "Ambient Sound");
  } catch (error) {
    await showFailureToast(error, { title: "Could not switch noise control" });
  }
}

import { Toast, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { restartHelper } from "./lib/helper-client";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Resetting Glass Overlay Helper…",
  });

  try {
    await restartHelper();
    await toast.hide();
    await showHUD("✓ Glass Overlay Helper Reset (launches on demand on next dictation)");
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not reset Glass Overlay Helper" });
  }
}

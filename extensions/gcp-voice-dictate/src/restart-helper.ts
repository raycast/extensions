import { Toast, showHUD, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { restartHelper } from "./lib/helper-client";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Restarting Glass Overlay Helper…",
  });

  try {
    const pong = await restartHelper();
    await toast.hide();
    await showHUD(`✓ Glass Overlay Helper Ready${pong.pid ? ` (PID ${pong.pid})` : ""}`);
  } catch (error) {
    await toast.hide();
    await showFailureToast(error, { title: "Could not restart Glass Overlay Helper" });
  }
}

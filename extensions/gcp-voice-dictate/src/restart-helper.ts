import { Toast, showHUD, showToast } from "@raycast/api";
import { restartHelper } from "./lib/helper-client";

export default async function Command() {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Restarting Glass Overlay Helper…",
  });

  try {
    const pong = await restartHelper();
    toast.style = Toast.Style.Success;
    toast.title = "Glass Overlay Helper Ready";
    toast.message = pong.pid ? `PID ${pong.pid}` : undefined;
    await showHUD(
      `✓ Glass Overlay Helper Ready${pong.pid ? ` (PID ${pong.pid})` : ""}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    toast.style = Toast.Style.Failure;
    toast.title = "Failed to Restart Helper";
    toast.message = message;
  }
}

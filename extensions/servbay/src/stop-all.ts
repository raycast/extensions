import { Toast, closeMainWindow, showHUD, showToast } from "@raycast/api";
import { stopAllServices, isServBayInstalled } from "./lib/servbay";

export default async function StopAllServBayServicesCommand() {
  await closeMainWindow();
  if (!isServBayInstalled()) {
    await showHUD("ServBay is not installed. Get it at servbay.com");
    return;
  }
  await showToast({
    style: Toast.Style.Animated,
    title: "Stopping all ServBay services...",
  });

  try {
    await stopAllServices();
    await showHUD("All ServBay services stopped");
  } catch (err) {
    await showHUD(
      `Failed to stop services: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

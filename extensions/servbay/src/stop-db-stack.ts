import { Toast, closeMainWindow, showHUD, showToast } from "@raycast/api";
import { stopDatabaseStack, isServBayInstalled } from "./lib/servbay";

export default async function StopDatabaseStackCommand() {
  await closeMainWindow();
  if (!isServBayInstalled()) {
    await showHUD("ServBay is not installed. Get it at servbay.com");
    return;
  }
  await showToast({
    style: Toast.Style.Animated,
    title: "Stopping ServBay database stack...",
  });

  try {
    const stoppedNames = await stopDatabaseStack();
    if (stoppedNames.length === 0) {
      await showHUD("All ServBay databases were already stopped");
    } else {
      await showHUD(`Stopped database stack: ${stoppedNames.join(", ")}`);
    }
  } catch (err) {
    await showHUD(
      `Failed to stop DB stack: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

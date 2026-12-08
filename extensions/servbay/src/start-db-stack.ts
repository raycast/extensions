import { Toast, closeMainWindow, showHUD, showToast } from "@raycast/api";
import { startDatabaseStack, isServBayInstalled } from "./lib/servbay";

export default async function StartDatabaseStackCommand() {
  await closeMainWindow();
  if (!isServBayInstalled()) {
    await showHUD("ServBay is not installed. Get it at servbay.com");
    return;
  }
  await showToast({
    style: Toast.Style.Animated,
    title: "Starting ServBay database stack...",
  });

  try {
    const names = await startDatabaseStack();
    if (names.length === 0) {
      await showHUD("No database packages are installed in ServBay");
    } else {
      await showHUD(`Database stack running: ${names.join(", ")}`);
    }
  } catch (err) {
    await showHUD(
      `Failed to start DB stack: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

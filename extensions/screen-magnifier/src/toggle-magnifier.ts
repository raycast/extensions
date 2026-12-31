import { closeMainWindow, showHUD } from "@raycast/api";
import { PERMISSION_MESSAGE, runningPid, startMagnifier, stopMagnifier } from "./magnifier";

export default async function Command() {
  // Close right away; starting the lens waits 0.8s to catch launch failures.
  await closeMainWindow();
  try {
    const pid = runningPid();
    if (pid) {
      stopMagnifier(pid);
      await showHUD("Magnifier off");
      return;
    }

    const result = await startMagnifier();
    if (result === "started") await showHUD("Magnifier on");
    else if (result === "no-permission") await showHUD(PERMISSION_MESSAGE);
    else await showHUD("Magnifier failed to start");
  } catch {
    await showHUD("Magnifier failed to start");
  }
}

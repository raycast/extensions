import { environment, LaunchType, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getTrackingSettings } from "./storage";
import { configureTracking, runTrackingTick } from "./tracking";

export default async function Command() {
  const foreground = environment.launchType === LaunchType.UserInitiated;
  let enabled = false;
  try {
    if (foreground) {
      if (!(await getTrackingSettings()).enabled) await configureTracking({ enabled: true });
      enabled = true;
    }
    const message = await runTrackingTick();
    if (foreground) await showHUD(message ? `Automatic tracking · ${message}` : "Automatic tracking stopped");
  } catch (error) {
    if (foreground) {
      await showFailureToast(error, {
        title: enabled ? "Tracking is enabled but the activity check failed" : "Could not enable automatic tracking",
      });
    } else {
      console.error("Automatic tracking failed", error);
    }
  }
}

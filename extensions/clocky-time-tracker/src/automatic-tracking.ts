import { environment, LaunchType, showHUD } from "@raycast/api";
import { getTrackingSettings } from "./storage";
import { configureTracking, runTrackingTick } from "./tracking";

export default async function Command() {
  const foreground = environment.launchType === LaunchType.UserInitiated;
  if (foreground && !(await getTrackingSettings()).enabled) {
    await configureTracking({ enabled: true });
  }
  const message = await runTrackingTick();
  if (foreground && message) await showHUD(`Automatic tracking · ${message}`);
}

import { environment, LaunchType, showHUD, updateCommandMetadata } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export default async function Command() {
  try {
    const now = new Date();
    await updateCommandMetadata({
      subtitle: now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    });
    if (environment.launchType === LaunchType.UserInitiated) {
      await showHUD(now.toLocaleTimeString());
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not show the time" });
  }
}

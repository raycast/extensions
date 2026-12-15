import { LaunchType, environment, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { rebuildIndex } from "./lib/raycast";

export default async function Command() {
  try {
    const built = await rebuildIndex();
    if (environment.launchType === LaunchType.UserInitiated) {
      await showHUD(
        `Indexed ${built.meta.count.toLocaleString()} folders in ${(built.meta.durationMs / 1000).toFixed(1)} s`,
      );
    }
  } catch (e) {
    // Background runs stay quiet; a manual run explains what went wrong.
    if (environment.launchType === LaunchType.UserInitiated) {
      await showFailureToast(e, { title: "Could not refresh the folder index" });
    } else {
      console.error("Background folder index refresh failed", e);
    }
  }
}

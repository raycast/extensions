import { LaunchType, environment, showHUD } from "@raycast/api";
import { rebuildIndex } from "./lib/raycast";

export default async function Command() {
  const built = await rebuildIndex();
  if (environment.launchType === LaunchType.UserInitiated) {
    await showHUD(
      `Indexed ${built.meta.count.toLocaleString()} folders in ${(built.meta.durationMs / 1000).toFixed(1)} s`,
    );
  }
}

import { LaunchType, environment } from "@raycast/api";
import { lastUsedAt, markUsed, refreshAll } from "./lib/busy";
import { shouldSkipBackground } from "./lib/schedule";

export default async function RefreshBusyData() {
  const background = environment.launchType === LaunchType.Background;
  if (!background) {
    markUsed();
    await refreshAll({ background: false });
    return;
  }
  // Switching workspace while you use Busy would get in your way.
  if (shouldSkipBackground(lastUsedAt(), Date.now())) return;
  try {
    const { failed } = await refreshAll({ background: true });
    if (failed.length) console.error(`Background refresh failed for ${failed.join(", ")}`);
  } catch (error) {
    console.error("Background refresh failed", error);
  }
}

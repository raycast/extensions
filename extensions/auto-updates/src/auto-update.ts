import { environment, LaunchType, showHUD, updateCommandMetadata } from "@raycast/api";
import { isAutoUpdateEnabled, setAutoUpdateEnabled } from "./auto-update-setting";
import { saveLastRun } from "./last-run";
import { runAutoUpdate, summarize } from "./updates/auto-update";

export default async function Command() {
  if (environment.launchType === LaunchType.UserInitiated) {
    await setAutoUpdateEnabled(true);
    await showHUD("Auto-update is on");
    return;
  }
  if (!(await isAutoUpdateEnabled())) return;

  const run = await runAutoUpdate();
  await saveLastRun(run);
  await updateCommandMetadata({ subtitle: summarize(run) });
}

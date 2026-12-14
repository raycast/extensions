import { getPreferenceValues, showHUD } from "@raycast/api";
import { refreshInBackground } from "./lib/refresh";
import { getSnapshot, isPaused, pauseAll, resumeAll } from "./lib/scheduler";
import { Preferences } from "./lib/types";

/** Pauses all timeouts for the configured duration, or resumes them when they are paused. */
export default async function TogglePause() {
  const { state } = await getSnapshot();
  if (isPaused(state)) {
    await resumeAll();
    await showHUD("▶️ Timeouts resumed");
    await refreshInBackground();
    return;
  }

  const minutes = Number(getPreferenceValues<Preferences>().defaultPauseMinutes);
  if (minutes > 0) {
    await pauseAll(minutes);
    await showHUD(`⏸ Timeouts paused for ${minutes >= 60 ? `${minutes / 60}h` : `${minutes}m`}`);
  } else {
    await pauseAll();
    await showHUD("⏸ Timeouts paused until resumed");
  }
  await refreshInBackground();
}

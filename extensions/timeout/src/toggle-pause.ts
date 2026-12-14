import { getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { refreshInBackground } from "./lib/refresh";
import { getSnapshot, isPaused, pauseAll, resumeAll } from "./lib/scheduler";

/** Pauses all timeouts for the configured duration, or resumes them when they are paused. */
export default async function TogglePause() {
  try {
    const { state } = await getSnapshot();
    if (isPaused(state)) {
      await resumeAll();
      await showHUD("▶️ Timeouts resumed");
    } else {
      const minutes = Number(getPreferenceValues<Preferences.TogglePause>().defaultPauseMinutes);
      if (minutes > 0) {
        await pauseAll(minutes);
        await showHUD(`⏸ Timeouts paused for ${minutes >= 60 ? `${minutes / 60}h` : `${minutes}m`}`);
      } else {
        await pauseAll();
        await showHUD("⏸ Timeouts paused until resumed");
      }
    }
    await refreshInBackground();
  } catch (error) {
    await showFailureToast(error, { title: "Could not pause or resume timeouts" });
  }
}

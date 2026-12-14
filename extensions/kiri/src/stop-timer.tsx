import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { stopTimer, tick } from "./lib/engine";

export default async function Command() {
  try {
    await tick();
    const stopped = await stopTimer();
    if (!stopped) {
      await showHUD("No Raycast timer is running. Blocks started on the website stop there.");
      return;
    }
    await showHUD(stopped.phase === "focus" ? "Block stopped. It was not saved." : "Break stopped");
  } catch (error) {
    await showFailureToast(error, { title: "Could not stop the timer" });
  }
}

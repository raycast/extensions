import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { refreshMenuBar, stopPlayback } from "./utils/playback";

export default async function Command() {
  try {
    const stopped = await stopPlayback();
    await showHUD(stopped > 0 ? "SomaFM stopped" : "No background SomaFM stream is playing");
    await refreshMenuBar();
  } catch (error) {
    await showFailureToast(error, { title: "Failed to stop playback" });
  }
}

import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleSound } from "./audio-logic";
import { RAIN_SOUND_ID } from "./sounds";

export default async function Command() {
  try {
    const result = await toggleSound(RAIN_SOUND_ID);
    await showHUD(result === "started" ? "Playing Rain" : "Stopped Rain");
  } catch (e) {
    await showFailureToast(e, { title: "Rain Sounds" });
  }
}

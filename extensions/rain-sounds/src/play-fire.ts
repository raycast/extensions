import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { toggleSound } from "./audio-logic";
import { FIRE_SOUND_ID } from "./sounds";

export default async function Command() {
  try {
    const result = await toggleSound(FIRE_SOUND_ID);
    await showHUD(result === "started" ? "Playing Fire" : "Stopped Fire");
  } catch (e) {
    await showFailureToast(e, { title: "Fire Sounds" });
  }
}

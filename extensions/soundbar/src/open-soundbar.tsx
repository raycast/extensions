import { closeMainWindow } from "@raycast/api";
import { openMixer, showFailure, soundbarPath } from "./lib/soundbar";

export default async function OpenSoundBar() {
  try {
    soundbarPath();
    await closeMainWindow();
    await openMixer();
  } catch (error) {
    await showFailure(error, "Couldn't open SoundBar");
  }
}

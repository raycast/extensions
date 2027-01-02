import { showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { stopSound } from "./audio-logic";

export default async function Command() {
  try {
    const stopped = stopSound();
    await showHUD(stopped ? "Stopped Sounds" : "Nothing was playing");
  } catch (e) {
    await showFailureToast(e, { title: "Rain Sounds" });
  }
}

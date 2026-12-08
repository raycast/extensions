import { Clipboard, closeMainWindow, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { lastDictation, showYapMissing } from "./yap";

export default async function Command() {
  try {
    const last = await lastDictation();
    if (!last) return showYapMissing();
    await closeMainWindow();
    await Clipboard.paste(last.text);
    await showHUD("Pasted your last dictation");
  } catch (error) {
    await showFailureToast(error, { title: "Could not paste your last dictation" });
  }
}

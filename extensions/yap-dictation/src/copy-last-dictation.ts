import { Clipboard, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { lastDictation, showYapMissing } from "./yap";

export default async function Command() {
  try {
    const last = await lastDictation();
    if (!last) return showYapMissing();
    await Clipboard.copy(last.text);
    await showHUD("Copied your last dictation");
  } catch (error) {
    await showFailureToast(error, { title: "Could not copy your last dictation" });
  }
}

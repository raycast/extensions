import { Clipboard, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getLatestEntry } from "./lib/history";

export default async function main() {
  try {
    const entry = getLatestEntry(undefined, (entry) => !entry.isError);
    if (!entry) {
      await showHUD("No transcriptions yet");
      return;
    }
    if (!entry.text.trim()) {
      await showHUD("The last transcript is empty");
      return;
    }
    await Clipboard.paste(entry.text);
    await showHUD("Pasted last transcript");
  } catch (err) {
    await showFailureToast(err, { title: "Could not paste transcript" });
  }
}

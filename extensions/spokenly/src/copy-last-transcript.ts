import { Clipboard, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getLatestEntry } from "./lib/history";

export default async function main() {
  try {
    const entry = getLatestEntry(
      undefined,
      (entry) => !entry.isError && Boolean(entry.text.trim()),
    );
    if (!entry) {
      await showHUD("No transcriptions yet");
      return;
    }
    await Clipboard.copy(entry.text);
    await showHUD("Copied last transcript");
  } catch (err) {
    await showFailureToast(err, { title: "Could not read history" });
  }
}

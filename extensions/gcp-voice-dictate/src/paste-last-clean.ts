import { Clipboard, closeMainWindow, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { consumePendingPaste, getLatestHistoryItem } from "./lib/history";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function Command() {
  try {
    const prefs = getPreferenceValues<Preferences>();

    // Check if the native glass overlay delegated an exact text payload (e.g. Raw vs Clean in Review Mode)
    const pending = await consumePendingPaste();
    if (pending && pending.text.length > 0) {
      await closeMainWindow();
      await Clipboard.paste(pending.text);
      if (pending.keepInClipboard && pending.cleanForClipboard) {
        await sleep(150);
        await Clipboard.copy(pending.cleanForClipboard);
      }
      return;
    }

    const latest = await getLatestHistoryItem();
    if (!latest || !latest.cleanText.trim()) {
      await showHUD("No clean dictations in history yet");
      return;
    }

    const clean = latest.cleanText.trim();
    const textToPaste = (prefs.appendTrailingSpace ?? true) ? `${clean} ` : clean;

    await closeMainWindow();
    await Clipboard.paste(textToPaste);

    if (prefs.keepInClipboard) {
      await sleep(150);
      await Clipboard.copy(clean);
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not paste dictation" });
  }
}

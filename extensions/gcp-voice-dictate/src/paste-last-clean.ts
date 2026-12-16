import {
  Clipboard,
  closeMainWindow,
  getPreferenceValues,
  showHUD,
} from "@raycast/api";
import { getLatestHistoryItem } from "./lib/history";
import { ExtensionPreferences } from "./lib/types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function Command() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const latest = getLatestHistoryItem();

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
}

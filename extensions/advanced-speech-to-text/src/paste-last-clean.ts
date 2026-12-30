import { Clipboard, LaunchProps, closeMainWindow, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getLatestHistoryItem } from "./lib/history";
import { LaunchPasteContext } from "./lib/types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function Command(props: LaunchProps<{ launchContext?: LaunchPasteContext }>) {
  try {
    const prefs = getPreferenceValues<Preferences>();
    const ctx = props.launchContext;

    // When invoked from the native glass overlay (e.g. Review Mode Raw vs. Clean), paste the exact requested text
    if (ctx && typeof ctx.text === "string" && ctx.text.length > 0) {
      await closeMainWindow();
      await Clipboard.paste(ctx.text);
      if (ctx.keepInClipboard && ctx.cleanForClipboard) {
        await sleep(150);
        await Clipboard.copy(ctx.cleanForClipboard);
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

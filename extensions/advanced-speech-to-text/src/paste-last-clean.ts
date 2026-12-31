import { Clipboard, LaunchProps, closeMainWindow, getPreferenceValues, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { getLatestHistoryItem } from "./lib/history";
import { LaunchPasteContext } from "./lib/types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pasteWithSafeKeepInClipboard(
  textToPaste: string,
  cleanForClipboard: string,
  keepInClipboard: boolean,
): Promise<void> {
  const previousText = keepInClipboard ? await Clipboard.readText() : undefined;
  await Clipboard.paste(textToPaste);
  if (keepInClipboard) {
    await sleep(150);
    const currentText = await Clipboard.readText();
    if (currentText === previousText || currentText === textToPaste) {
      await Clipboard.copy(cleanForClipboard);
    }
  }
}

export default async function Command(props: LaunchProps<{ launchContext?: LaunchPasteContext }>) {
  try {
    const prefs = getPreferenceValues<Preferences>();
    const ctx = props.launchContext;

    // When invoked from the native glass overlay (e.g. Review Mode Raw vs. Clean), paste the exact requested text
    if (ctx && typeof ctx.text === "string" && ctx.text.length > 0) {
      await closeMainWindow();
      await pasteWithSafeKeepInClipboard(
        ctx.text,
        ctx.cleanForClipboard ?? ctx.text,
        Boolean(ctx.keepInClipboard && ctx.cleanForClipboard),
      );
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
    await pasteWithSafeKeepInClipboard(textToPaste, clean, prefs.keepInClipboard ?? true);
  } catch (error) {
    await showFailureToast(error, { title: "Could not paste dictation" });
  }
}

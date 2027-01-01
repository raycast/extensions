import { Clipboard, closeMainWindow, getPreferenceValues, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import {
  STOP_DICTATION_IPC_TIMEOUT_MS,
  buildSessionConfig,
  ensureHelperRunning,
  sendIPCCommand,
} from "./lib/helper-client";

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

export default async function Command() {
  const prefs = getPreferenceValues<Preferences>();
  const apiKey = (prefs.geminiApiKey ?? "").trim();

  if (!apiKey) {
    await showFailureToast("Paste your Google Gemini API key in extension preferences.", {
      title: "Gemini API Key Required",
      primaryAction: {
        title: "Open Extension Preferences",
        onAction: () => {
          openExtensionPreferences();
        },
      },
    });
    return;
  }

  try {
    await closeMainWindow();
    await ensureHelperRunning();

    const config = buildSessionConfig(prefs);
    const result = await sendIPCCommand(
      {
        cmd: "toggle",
        performPasteInHelper: false,
        config,
      },
      STOP_DICTATION_IPC_TIMEOUT_MS,
    );

    if (!result.ok) {
      await showHUD(`Dictate Error: ${result.error ?? "Unknown error"}`);
      return;
    }

    if (result.action === "started") {
      return;
    }

    if (result.action === "stopped") {
      const cleanText = (result.cleanText ?? "").trim();
      if (!cleanText) {
        return;
      }

      const finishMode = result.finishBehavior ?? prefs.finishBehavior ?? "auto_paste";
      if (finishMode === "auto_paste") {
        const textToPaste = (prefs.appendTrailingSpace ?? true) ? `${cleanText} ` : cleanText;
        await pasteWithSafeKeepInClipboard(textToPaste, cleanText, prefs.keepInClipboard ?? true);
      }

      if (result.historyWarning) {
        await showFailureToast(result.historyWarning, {
          title: "Dictation completed, but could not save to history",
        });
      }
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle dictation" });
  }
}

import { Clipboard, closeMainWindow, getPreferenceValues, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { buildSessionConfig, ensureHelperRunning, sendIPCCommand } from "./lib/helper-client";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
      20000,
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
        await Clipboard.paste(textToPaste);
        if (prefs.keepInClipboard) {
          await sleep(150);
          await Clipboard.copy(cleanText);
        }
      }
    }
  } catch (error) {
    await showFailureToast(error, { title: "Could not toggle dictation" });
  }
}

import {
  Clipboard,
  Toast,
  closeMainWindow,
  getPreferenceValues,
  openExtensionPreferences,
  showHUD,
  showToast,
} from "@raycast/api";
import {
  buildSessionConfig,
  ensureHelperRunning,
  sendIPCCommand,
} from "./lib/helper-client";
import { ExtensionPreferences } from "./lib/types";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function Command() {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const apiKey = (prefs.geminiApiKey ?? "").trim();

  if (!apiKey) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Gemini API Key Required",
      message: "Paste your GCP Gemini API key in extension preferences.",
      primaryAction: {
        title: "Open Preferences",
        onAction: () => {
          openExtensionPreferences();
        },
      },
    });
    return;
  }

  try {
    // Close Raycast window immediately if opened from root search so focus returns to active app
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
      // Glass overlay is now live on screen without stealing focus
      return;
    }

    if (result.action === "stopped") {
      const cleanText = (result.cleanText ?? "").trim();
      if (!cleanText) {
        return;
      }

      const finishMode =
        result.finishBehavior ?? prefs.finishBehavior ?? "auto_paste";
      if (finishMode === "auto_paste") {
        const textToPaste =
          (prefs.appendTrailingSpace ?? true) ? `${cleanText} ` : cleanText;
        await Clipboard.paste(textToPaste);
        if (prefs.keepInClipboard) {
          await sleep(150);
          await Clipboard.copy(cleanText);
        }
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await showHUD(`GCP Voice Dictate failed: ${message}`);
  }
}

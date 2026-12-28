import { Clipboard, closeMainWindow, getFrontmostApplication, getSelectedText, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { loadModelCatalog } from "../config/providers";
import { loadCommands } from "../storage/commands";
import { isAbortError } from "./chat-completions";
import { findCommand, generateCommandText } from "./command-run";
import { getErrorMessage } from "./guards";

/** Failure notice shown when the command cannot read a selection, on both panel and no-view commands. */
export const SELECT_TEXT_TITLE = "Select Text to Continue";
export const SELECT_TEXT_HINT = "Select the text you want to use, then try again.";

export interface InPlaceCommandOptions {
  /** Command id in commands.json. */
  commandId: string;
  /** Human-readable command name used in failure notices. */
  commandTitle: string;
  /** Animated toast title shown while generating. */
  workingTitle: string;
  /** Success toast title after replacement. */
  successTitle: string;
  /** Optional target language override (Translate only). */
  language?: string;
}

export interface GuardedReplaceOptions {
  /** Selection captured before the command started. */
  original: string;
  /** App name captured before the command started; must be an identifiable non-Raycast app. */
  originalApp: string;
  /** Text to paste over the original selection. */
  replacement: string;
  /** Success notice title. */
  successTitle: string;
  /** Existing animated HUD/toast to update instead of showing a new one. */
  toast?: Toast;
}

/** Re-check app and selection, then paste over the original. Caller must have closed the Raycast window first. */
export async function replaceSelectedText(options: GuardedReplaceOptions): Promise<boolean> {
  const { original, originalApp, replacement, successTitle, toast } = options;
  let currentText: string | undefined;
  let currentApp: string | undefined;
  try {
    [currentText, currentApp] = await Promise.all([
      getSelectedText().catch(() => undefined),
      getFrontmostApplication()
        .then((app) => app.name)
        .catch(() => undefined),
    ]);
  } catch {
    // Ignore: handled by the checks below.
  }

  const appMatches = Boolean(originalApp && originalApp !== "Raycast" && currentApp === originalApp);

  const fail = async (title: string, message?: string) => {
    if (toast) {
      toast.style = Toast.Style.Failure;
      toast.title = title;
      if (message) toast.message = message;
    } else {
      await showToast({ style: Toast.Style.Failure, title, message });
    }
  };

  if (!appMatches || currentText !== original) {
    await fail("Selection changed — not replaced", "The selected text or app changed. Nothing was overwritten.");
    return false;
  }

  await Clipboard.paste(replacement);
  if (toast) {
    toast.style = Toast.Style.Success;
    toast.title = successTitle;
  } else {
    await showToast({ style: Toast.Style.Success, title: successTitle });
  }
  return true;
}

/** Shared no-view flow: capture selection, generate, guarded write-back, HUD feedback. */
export async function runInPlaceCommand(options: InPlaceCommandOptions): Promise<void> {
  const { commandId, commandTitle, workingTitle, successTitle, language } = options;
  let toast: Toast | undefined;
  try {
    // 1. Capture the original selection and the frontmost app.
    let original: string;
    let appName: string;
    try {
      [original, appName] = await Promise.all([getSelectedText(), getFrontmostApplication().then((app) => app.name)]);
    } catch (error) {
      await showFailureToast(error, { title: SELECT_TEXT_TITLE, message: SELECT_TEXT_HINT });
      return;
    }
    if (!original.trim() || !appName || appName === "Raycast") {
      await showToast({ style: Toast.Style.Failure, title: SELECT_TEXT_TITLE, message: SELECT_TEXT_HINT });
      return;
    }

    // Close Raycast immediately so the command feels instant and focus returns to the source app.
    // From here on showToast falls back to HUD (which needs no window).
    await closeMainWindow();

    // 2. Load config and start a persistent (animated) toast — window is closed, so this is a HUD.
    toast = await showToast({ style: Toast.Style.Animated, title: workingTitle });
    const [store, catalog] = await Promise.all([loadCommands(), loadModelCatalog()]);
    const command = findCommand(store.commands, commandId);
    if (!command) {
      toast.style = Toast.Style.Failure;
      toast.title = `${commandTitle} config not found`;
      return;
    }

    // 3. Generate the output.
    let output: string;
    try {
      const result = await generateCommandText({ command, catalog, selectedText: original, language });
      if (result.incompleteReason) {
        // Never overwrite the original selection with a truncated answer.
        toast.style = Toast.Style.Failure;
        toast.title = `${commandTitle} incomplete`;
        toast.message = result.incompleteReason;
        return;
      }
      output = result.text;
    } catch (error) {
      if (isAbortError(error)) return;
      // Animated toast is already visible in no-view (as a HUD) — update it instead of stacking a second failure toast.
      toast.style = Toast.Style.Failure;
      toast.title = `${commandTitle} failed`;
      toast.message = getErrorMessage(error);
      return;
    }
    if (!output.trim()) {
      toast.style = Toast.Style.Failure;
      toast.title = "The model returned no text";
      return;
    }

    // 4. Guarded write-back: re-check app and selection before pasting.
    await replaceSelectedText({ original, originalApp: appName, replacement: output, successTitle, toast });
  } catch (error) {
    if (toast) {
      // Reuse the existing HUD/toast so we never stack two failure notices.
      toast.style = Toast.Style.Failure;
      toast.title = `${commandTitle} failed`;
      toast.message = getErrorMessage(error);
    } else {
      // Failure happened before the animated toast was created (window may still be open).
      await showFailureToast(error, { title: `${commandTitle} failed` });
    }
  }
}

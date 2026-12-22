import {
  Clipboard,
  closeMainWindow,
  getFrontmostApplication,
  getSelectedText,
  LaunchProps,
  showToast,
  Toast,
} from "@raycast/api";
import { loadModelCatalog } from "./config/providers";
import { generateTranslation, findCommand } from "./lib/command-run";
import { isAbortError } from "./lib/chat-completions";
import { getErrorMessage } from "./lib/guards";
import { loadCommands } from "./storage/commands";

type TranslateInPlaceLaunchProps = LaunchProps<{ arguments: Arguments.AiTranslateInPlace }>;

/** No-view command: translate the selection and replace it in place, with guarded write-back. */
export default async function Command(props: TranslateInPlaceLaunchProps) {
  const language = props.arguments.language;
  let toast: Toast | undefined;
  try {
    // 1. Capture the original selection and the frontmost app.
    let original: string;
    let appName: string;
    try {
      [original, appName] = await Promise.all([getSelectedText(), getFrontmostApplication().then((app) => app.name)]);
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "No text selected", message: getErrorMessage(error) });
      return;
    }
    if (!original.trim()) {
      await showToast({ style: Toast.Style.Failure, title: "No text selected" });
      return;
    }

    // Close Raycast immediately so the command feels instant and focus returns to the source app.
    // From here on showToast falls back to HUD (which needs no window).
    await closeMainWindow();

    // 2. Load config and start a persistent (animated) toast — window is closed, so this is a HUD.
    toast = await showToast({ style: Toast.Style.Animated, title: "Translating…" });
    const [store, catalog] = await Promise.all([loadCommands(), loadModelCatalog()]);
    const command = findCommand(store.commands, "translate-in-place");
    if (!command) {
      toast.style = Toast.Style.Failure;
      toast.title = "Translation config not found";
      return;
    }

    // 3. Generate the translation.
    let translation: string;
    try {
      translation = await generateTranslation({ command, catalog, selectedText: original, language });
    } catch (error) {
      if (isAbortError(error)) return;
      // Animated toast is already visible in no-view (as a HUD) — update it instead of stacking a second failure toast.
      toast.style = Toast.Style.Failure;
      toast.title = "Translation failed";
      toast.message = getErrorMessage(error);
      return;
    }
    if (!translation.trim()) {
      toast.style = Toast.Style.Failure;
      toast.title = "The model returned no translation";
      return;
    }

    // 4. Guarded write-back: re-check app and selection before pasting.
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
    if (currentApp !== appName || currentText !== original) {
      toast.style = Toast.Style.Failure;
      toast.title = "Selection changed — not replaced";
      toast.message = "The selected text or app changed. Nothing was overwritten.";
      return;
    }

    // 5. Paste the translation over the original selection.
    await Clipboard.paste(translation);
    toast.style = Toast.Style.Success;
    toast.title = "Replaced with translation";
  } catch (error) {
    const message = getErrorMessage(error);
    if (toast) {
      // Reuse the existing HUD/toast so we never stack two failure notices.
      toast.style = Toast.Style.Failure;
      toast.title = "Translate In Place failed";
      toast.message = message;
    } else {
      // Failure happened before the animated toast was created (window may still be open).
      await showToast({ style: Toast.Style.Failure, title: "Translate In Place failed", message });
    }
  }
}

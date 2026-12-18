import { Clipboard, launchCommand, LaunchType, openExtensionPreferences, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { cookieIssue, needsLogin } from "./run.js";
import { isSiteBlock } from "./site-block.js";

const titles = { doctor: "Check Tools", history: "Download History", index: "Download" };

export async function openCommand(name: keyof typeof titles, context?: { url: string }) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${titles[name]}` });
  }
}

export function failureActions(toast: Toast, message: string): boolean {
  const copy = { title: "Copy Error", onAction: () => Clipboard.copy(message) };
  toast.primaryAction = copy;
  toast.secondaryAction = undefined;
  if (isSiteBlock(message)) return false;
  if (
    cookieIssue(message) ||
    needsLogin(message) ||
    /ENOSPC|no space left|disk full|EACCES|permission denied/i.test(message)
  ) {
    toast.primaryAction = { title: "Open Extension Preferences", onAction: openExtensionPreferences };
    toast.secondaryAction = copy;
    return false;
  }
  toast.secondaryAction = { title: "Check Tools", onAction: () => openCommand("doctor") };
  return true;
}

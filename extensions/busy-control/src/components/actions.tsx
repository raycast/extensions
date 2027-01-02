import { Action, Icon, Keyboard, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { toBusyError } from "../api/errors";

interface RunOptions {
  /** Text while the request is in progress. */
  progress: string;
  success: string;
  /** Text when `work` returns false because there was nothing to do. */
  nothingToDo?: string;
  work: (toast: Toast) => Promise<unknown>;
  /** Closes Raycast and shows the result as a HUD. Use it for actions that end the task. */
  close?: boolean;
}

/** Runs a device operation with consistent feedback. Returns true on success. */
export async function runAction({ progress, success, nothingToDo, work, close }: RunOptions): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: progress });
  let result: string;
  try {
    result = (await work(toast)) === false && nothingToDo ? nothingToDo : success;
  } catch (error) {
    await showFailure(error, toast);
    return false;
  }
  if (close) {
    await toast.hide();
    await showHUD(result);
  } else {
    toast.style = Toast.Style.Success;
    toast.title = result;
  }
  return true;
}

export async function showFailure(error: unknown, existing?: Toast): Promise<void> {
  const failure = toBusyError(error);
  const toast = existing ?? (await showToast({ style: Toast.Style.Failure, title: failure.title }));
  toast.style = Toast.Style.Failure;
  toast.title = failure.title;
  toast.message = failure.message;
  if (failure.needsPreferences) {
    toast.primaryAction = { title: "Open Preferences", onAction: () => openExtensionPreferences() };
  }
}

export function PreferencesAction() {
  return (
    <Action
      title="Open Extension Preferences"
      icon={Icon.Gear}
      shortcut={{ modifiers: ["cmd", "shift"], key: "," }}
      onAction={openExtensionPreferences}
    />
  );
}

export function RefreshAction({ onRefresh, title = "Refresh" }: { onRefresh: () => void; title?: string }) {
  return (
    <Action title={title} icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={onRefresh} />
  );
}

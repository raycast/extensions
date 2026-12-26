import { showToast, Toast } from "@raycast/api";
import { notifySystem } from "./replacements";

let pendingRefresh = Promise.resolve();

export async function refreshAfterSave(title: string, message?: string) {
  // A slow refresh must not overwrite a newer snapshot when edits happen in quick succession.
  pendingRefresh = pendingRefresh.then(notifySystem, notifySystem);
  try {
    await pendingRefresh;
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Changes Saved, but macOS Did Not Refresh",
      message: "Check Text Replacements in System Settings.",
    });
    return;
  }
  await showToast({ style: Toast.Style.Success, title, message });
}

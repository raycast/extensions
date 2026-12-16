import { labels } from "./labels";
import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { openRecycleBin } from "./recycle-bin";

export default async function openInExplorer() {
  try {
    await openRecycleBin();
    await closeMainWindow();
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: labels.openError,
      message: labels.checkExplorer,
    });
  }
}

import { Clipboard, confirmAlert, Icon, open, showHUD, showToast, Toast } from "@raycast/api";
import { isMacShotInstalled } from "./actions";
import { fullDiskAccessUrl, isPermissionError, loadCaptures } from "./history-store";
import { offerToInstallMacShot } from "./install";

export default async function Command() {
  try {
    const captures = await loadCaptures();
    if (captures.length === 0) {
      if (!(await isMacShotInstalled())) {
        await offerToInstallMacShot(isMacShotInstalled);
        return;
      }
      await showToast({ style: Toast.Style.Failure, title: "No captures in macshot's history" });
      return;
    }

    // History is ordered by last edit, but "last capture" means the one taken most recently.
    const latest = captures.reduce((a, b) => (b.takenAt > a.takenAt ? b : a));
    await Clipboard.copy({ file: latest.imagePath });
    await showHUD("Copied last capture");
  } catch (error) {
    if (isPermissionError(error)) {
      // A dialog, because a toast disappears before its button can be used once the command ends.
      const shouldOpenSettings = await confirmAlert({
        title: "Raycast can't read macshot's history",
        message: "Give Raycast Full Disk Access, then restart it.",
        icon: Icon.Lock,
        primaryAction: { title: "Open Full Disk Access Settings" },
      });
      if (shouldOpenSettings) {
        await open(fullDiskAccessUrl);
      }
      return;
    }
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not copy last capture",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

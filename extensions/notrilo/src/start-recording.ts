import { closeMainWindow, open, showHUD, showToast, Toast } from "@raycast/api";
import { recordLink } from "./lib/links";

/** Opens the Notrilo desktop app (Mac or Windows) on its record screen. Recording itself starts on one tap there (D-052). */
export default async function Command() {
  try {
    await open(recordLink());
    await closeMainWindow();
    await showHUD("Notrilo is ready to record");
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: "Notrilo is not installed",
      message: "Download the desktop app at notrilo.com/download",
    });
  }
}

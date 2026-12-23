import { showToast, Toast, Clipboard, open, closeMainWindow, getPreferenceValues } from "@raycast/api";
import { isValidUrl } from "./url";

export default async function Main() {
  await closeMainWindow();

  const prefs = getPreferenceValues<Preferences.OpenLatestUrlFromClipboard>();
  for (let i = 0; i <= 5; i++) {
    const { text } = await Clipboard.read({ offset: i });
    const trimmedText = text?.trim();
    if (trimmedText && isValidUrl(trimmedText, prefs)) {
      await open(trimmedText);
      await showToast(Toast.Style.Success, "Opened URL from clipboard", trimmedText);
      return;
    }
  }
  await showToast(Toast.Style.Failure, "No URL found in the last 5 clipboard history items");
}

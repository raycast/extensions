import { closeMainWindow, getPreferenceValues, getSelectedText, open, showToast, Toast } from "@raycast/api";
import { isValidUrl } from "./url";

export default async function Command() {
  const text = await getSelectedText().catch(() => "");
  const url = text.trim();
  if (!url || /\s/.test(url) || !isValidUrl(url, getPreferenceValues<Preferences.OpenSelectedUrl>())) {
    await showToast(Toast.Style.Failure, "Select a single URL with an enabled protocol");
    return;
  }

  try {
    await closeMainWindow();
    await open(url);
  } catch {
    await showToast(Toast.Style.Failure, "Could not open the selected URL");
  }
}

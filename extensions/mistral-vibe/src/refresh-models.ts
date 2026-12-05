import { AI, getPreferenceValues, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { apiKeyFrom } from "./vibe";

export default async function Command() {
  // The key is optional so Raycast never blocks this command: while it's unset, open the preferences to add it.
  if (!apiKeyFrom(getPreferenceValues<Preferences>())) {
    await showHUD("Add your Mistral Vibe API key, then run Refresh Models again");
    await openExtensionPreferences();
    return;
  }
  try {
    await AI.refreshModels();
    await showHUD("Refreshed Mistral Vibe models");
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not refresh Mistral Vibe models",
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
  }
}

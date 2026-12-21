import { AI, getPreferenceValues, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { apiKeyFrom } from "./vibe";

export default async function Command() {
  // Raycast still runs the command when the key was cleared in Settings, so send the user back to add it.
  if (!apiKeyFrom(getPreferenceValues<Preferences>())) {
    await showHUD("Add your Mistral API key to load the models");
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

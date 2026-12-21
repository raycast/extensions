import { AI, openExtensionPreferences, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export default async function Command() {
  try {
    await AI.refreshModels();
    await showHUD("Refreshed Vercel AI models");
  } catch (error) {
    await showFailureToast(error, {
      title: "Could not refresh Vercel AI models",
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
  }
}

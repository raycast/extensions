import { open, openExtensionPreferences, showHUD, showToast, Toast } from "@raycast/api";
import { keySettingsUrl, type SaveResult } from "./api";

/** Saving: a HUD when it worked, a toast with the reason when not. Resolves to whether it worked. */
export async function saving(work: () => Promise<SaveResult>): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to Cuelore…" });
  try {
    const result = await work();
    await toast.hide();
    await showHUD(result.message === "Already saved" ? "Already in Cuelore" : "Saved to Cuelore");
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not save";
    toast.message = error instanceof Error ? error.message : String(error);
    toast.primaryAction = { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
    toast.secondaryAction = { title: "Open Settings in Cuelore", onAction: () => open(keySettingsUrl()) };
    return false;
  }
}

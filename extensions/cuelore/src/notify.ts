import { open, showHUD, showToast, Toast } from "@raycast/api";
import type { SaveResult } from "./api";

/** Saving from a no-view command: a HUD when it worked, a toast with the reason when not. */
export async function saving(work: () => Promise<SaveResult>) {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to Cuelore…" });
  try {
    const result = await work();
    await toast.hide();
    await showHUD(result.message === "Already saved" ? "Already in Cuelore" : "Saved to Cuelore");
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not save";
    toast.message = error instanceof Error ? error.message : String(error);
    toast.primaryAction = {
      title: "Open Settings in Cuelore",
      onAction: () => open("https://app.cuelore.com/settings/developer"),
    };
  }
}

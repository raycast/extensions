import { AI, showToast, Toast } from "@raycast/api";
import { GrokError, apiKey, loadModels } from "./xai";

export default async function Command() {
  const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing Grok models" });
  try {
    // Validate the key here so a bad key shows a clear error instead of a silent no-op.
    const models = await loadModels(apiKey());
    await AI.refreshModels();
    toast.style = Toast.Style.Success;
    toast.title = `Refreshed ${models.length} Grok ${models.length === 1 ? "model" : "models"}`;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = "Could not refresh Grok models";
    toast.message = error instanceof GrokError ? error.message : String(error);
  }
}

import { Alert, Toast, confirmAlert, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { resetProvidersConfig } from "../config/providers-writer";

/** Confirm and reset providers.yaml to the default empty config, then refresh the caller's view. */
export async function resetConfigWithConfirm(onSaved: () => void): Promise<void> {
  const confirmed = await confirmAlert({
    title: "Reset Configuration?",
    message:
      "Your providers.yaml has an invalid structure. Reset restores the default empty config; existing models and API keys will be removed.",
    primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;

  try {
    await resetProvidersConfig();
    await showToast({ style: Toast.Style.Success, title: "Configuration reset" });
    onSaved();
  } catch (error) {
    await showFailureToast(error, { title: "Failed to reset config" });
  }
}

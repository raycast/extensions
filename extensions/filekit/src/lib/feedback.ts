import { open } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { describeError, isFileKitError } from "./errors";
import { AUTOMATION_SETTINGS_URL } from "./finder/context";

/** Shows a failure toast with a fix-it action where one exists. Toasts become HUDs when Raycast is closed. */
export async function showFailure(error: unknown, fallbackTitle?: string): Promise<void> {
  const { title, message } = describeError(error);
  const finderBlocked = isFileKitError(error) && error.code === "finder-permission-denied";
  await showFailureToast(error, {
    title: fallbackTitle && !isFileKitError(error) ? fallbackTitle : title,
    message,
    ...(finderBlocked
      ? { primaryAction: { title: "Open Automation Settings", onAction: () => void open(AUTOMATION_SETTINGS_URL) } }
      : {}),
  });
}

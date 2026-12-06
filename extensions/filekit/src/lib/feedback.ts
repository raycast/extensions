import { open, showToast, Toast } from "@raycast/api";
import { describeError, isFileKitError } from "./errors";
import { AUTOMATION_SETTINGS_URL } from "./finder/context";

/** Shows a failure toast with a fix-it action where one exists. Toasts become HUDs when Raycast is closed. */
export async function showFailure(error: unknown, fallbackTitle?: string): Promise<void> {
  const { title, message } = describeError(error);
  const options: Toast.Options = {
    style: Toast.Style.Failure,
    title: fallbackTitle && !isFileKitError(error) ? fallbackTitle : title,
    message,
  };
  if (isFileKitError(error) && error.code === "finder-permission-denied") {
    options.primaryAction = {
      title: "Open Automation Settings",
      onAction: () => {
        void open(AUTOMATION_SETTINGS_URL);
      },
    };
  }
  await showToast(options);
}

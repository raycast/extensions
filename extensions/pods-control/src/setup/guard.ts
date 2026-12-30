import { showFailureToast } from "@raycast/utils";
import { isCliInstalled } from "../cli/discovery";
import { createCopyErrorAction, getErrorMessage } from "../feedback/error-actions";
import { promptForCliInstallation } from "./installation";

export async function runWithCliGuard(
  perform: () => Promise<void>,
  options: { onUnavailable?: () => Promise<void> } = {},
): Promise<void> {
  try {
    if (!isCliInstalled()) {
      await options.onUnavailable?.();
      await promptForCliInstallation();
      return;
    }
    await perform();
  } catch (error) {
    const message = getErrorMessage(error);
    await showFailureToast(error, {
      title: "Command failed",
      message,
      primaryAction: createCopyErrorAction(message),
    });
  }
}

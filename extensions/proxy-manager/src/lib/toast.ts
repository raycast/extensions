import { Alert, Color, Icon, confirmAlert } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { errorMessage, isNotRunning, launchApp } from "./control";

/** Failure toast that offers the one action which unblocks the common cause. */
export async function reportFailure(error: unknown, title: string): Promise<void> {
  await showFailureToast(error, {
    title,
    message: errorMessage(error),
    ...(isNotRunning(error)
      ? {
          primaryAction: {
            title: "Open Proxy Manager",
            onAction: () => {
              void launchApp();
            },
          },
        }
      : {}),
  });
}

export async function confirmDestructive(options: {
  title: string;
  message: string;
  actionTitle: string;
}): Promise<boolean> {
  return confirmAlert({
    icon: { source: Icon.Trash, tintColor: Color.Red },
    title: options.title,
    message: options.message,
    primaryAction: { title: options.actionTitle, style: Alert.ActionStyle.Destructive },
  });
}

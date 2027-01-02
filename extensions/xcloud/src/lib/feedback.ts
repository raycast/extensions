import { Alert, Toast, confirmAlert, open, openExtensionPreferences, showToast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { ApiError } from "./api";
import { UnconfirmedError } from "./poll";

export const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function errorAction(error: unknown): Toast.ActionOptions | undefined {
  if (!(error instanceof ApiError)) return undefined;
  if (error.status === 401 || error.code === "invalid_url") {
    return { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() };
  }
  const { dashboardUrl } = error;
  return dashboardUrl ? { title: "Open in xCloud", onAction: () => open(dashboardUrl) } : undefined;
}

function setFailure(toast: Toast, title: string, error: unknown) {
  toast.style = Toast.Style.Failure;
  toast.title = title;
  toast.message = errorMessage(error);
  toast.primaryAction = errorAction(error);
}

export async function showError(title: string, error: unknown): Promise<void> {
  await showFailureToast(error, { title, primaryAction: errorAction(error) });
}

type Outcome = { title: string; message?: string; style?: Toast.Style; primaryAction?: Toast.ActionOptions };

/** Runs one action behind a toast. `work` may change the toast while it waits. */
export async function withToast(
  labels: { loading: string; failure: string },
  work: (toast: Toast) => Promise<Outcome>,
): Promise<boolean> {
  const toast = await showToast({ style: Toast.Style.Animated, title: labels.loading });
  try {
    const outcome = await work(toast);
    toast.style = outcome.style ?? Toast.Style.Success;
    toast.title = outcome.title;
    toast.message = outcome.message;
    toast.primaryAction = outcome.primaryAction;
    return toast.style === Toast.Style.Success;
  } catch (error) {
    if (error instanceof UnconfirmedError) {
      const currentAction = toast.primaryAction;
      setFailure(toast, "Started, but could not confirm the result", error.reason);
      toast.primaryAction ??= currentAction;
    } else {
      setFailure(toast, labels.failure, error);
    }
    return false;
  }
}

export const confirm = (title: string, message: string, button: string, destructive = false) =>
  confirmAlert({
    title,
    message,
    primaryAction: {
      title: button,
      style: destructive ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
    },
  });

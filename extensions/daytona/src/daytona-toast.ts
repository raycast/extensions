import { Toast, open } from "@raycast/api";
import type { Sandbox } from "@daytona/sdk/v2";
import { getDaytonaErrorMessage } from "./daytona-client";
import { getSandboxUrl } from "./dashboard-url";

export function setToastFailure(toast: Toast, title: string, error: unknown): void {
  toast.style = Toast.Style.Failure;
  toast.title = title;
  toast.message = getDaytonaErrorMessage(error);
}

export function setSandboxCreatedToast(toast: Toast, sandbox: Sandbox, message?: string): void {
  const isStarted = sandbox.state === "started";

  toast.style = Toast.Style.Success;
  toast.title = isStarted ? "Sandbox created" : "Sandbox is waiting to start";
  toast.message = message ?? `${sandbox.name} (${sandbox.id})`;
  toast.primaryAction = {
    title: "Open in Dashboard",
    onAction: () => open(getSandboxUrl(sandbox.id)),
  };

  if (!isStarted) {
    toast.secondaryAction = {
      title: "Cancel Creation",
      onAction: () => cancelCreation(toast, sandbox),
    };
  }
}

async function cancelCreation(toast: Toast, sandbox: Sandbox): Promise<void> {
  toast.style = Toast.Style.Animated;
  toast.title = "Canceling creation";
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;

  try {
    await sandbox.delete();
    toast.style = Toast.Style.Success;
    toast.title = "Creation canceled";
  } catch (error) {
    setToastFailure(toast, "Failed to cancel creation", error);
  }
}

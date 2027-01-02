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
  toast.style = Toast.Style.Success;
  toast.title = sandbox.state === "started" ? "Sandbox created" : "Sandbox is waiting to start";
  toast.message = message ?? `${sandbox.name} (${sandbox.id})`;
  toast.primaryAction = {
    title: "Open in Dashboard",
    onAction: () => open(getSandboxUrl(sandbox.id)),
  };
}

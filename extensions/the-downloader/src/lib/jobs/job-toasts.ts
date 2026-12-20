import { Toast } from "@raycast/api";

// Toasts the commands share for their background jobs. Raycast-bound: nothing the worker reaches may import this.

/** Paint a job whose worker died before it finished; true when `error` says it did. Nothing to retry from here. */
export function interruptedToast(toast: Toast, error: unknown): boolean {
  if (!(error instanceof Error && error.name === "InterruptedError")) return false;
  toast.style = Toast.Style.Failure;
  toast.title = "Download Interrupted";
  toast.message = error.message;
  toast.primaryAction = undefined;
  toast.secondaryAction = undefined;
  return true;
}

import { Toast, showToast } from "@raycast/api";

import { PendingTaskError } from "@/api/request";

type Titles = {
  loading: string;
  success: string;
  failure: string;
};

type SuccessDetails = Pick<Toast.Options, "message" | "primaryAction" | "secondaryAction">;

/** Runs an action behind a progress toast. Returns whether it succeeded. */
export async function withToast<T>(
  { loading, success, failure }: Titles,
  action: () => Promise<T>,
  describeSuccess?: (result: T) => SuccessDetails,
) {
  const toast = await showToast({ style: Toast.Style.Animated, title: loading });

  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = success;
    Object.assign(toast, describeSuccess?.(result));
    return true;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = error instanceof PendingTaskError ? "inFakt is still processing the request" : failure;
    toast.message = error instanceof Error ? error.message : undefined;
    return false;
  }
}

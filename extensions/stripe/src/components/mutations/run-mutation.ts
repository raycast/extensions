import { showToast, Toast } from "@raycast/api";
import type { Environment } from "@src/types";
import { handleStripeError } from "@src/utils/error-handling";

/**
 * Runs a Stripe mutation behind a progress toast. On success the toast turns into `successTitle`; on failure
 * one failure toast is shown through `handleStripeError` (which hides API keys) and `undefined` is returned.
 */
export const runMutation = async <T>({
  progressTitle,
  successTitle,
  failureContext,
  environment,
  action,
}: {
  /** e.g. "Processing refund" */
  progressTitle: string;
  /** e.g. "Refunded $12.50"; may depend on the result. */
  successTitle: string | ((result: T) => string);
  /** Completes "Failed to …", e.g. "process refund". */
  failureContext: string;
  environment: Environment;
  action: () => Promise<T>;
}): Promise<T | undefined> => {
  const toast = await showToast({ style: Toast.Style.Animated, title: `${progressTitle}…` });
  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = typeof successTitle === "function" ? successTitle(result) : successTitle;
    return result;
  } catch (error) {
    await toast.hide();
    await handleStripeError(error, failureContext, environment);
    return undefined;
  }
};

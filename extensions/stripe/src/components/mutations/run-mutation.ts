import { showToast, Toast } from "@raycast/api";
import type { Environment } from "@src/types";
import { handleMutationError } from "@src/utils/error-handling";
import { showReadOnlyToast } from "@src/components/mutations/read-only";

/**
 * Runs a Stripe mutation behind a progress toast. On success the toast turns into `successTitle`; on failure
 * one failure toast is shown through `handleMutationError` (which hides API keys) and `undefined` is returned.
 * A permission error (403, typically a restricted key without write access) gets a message that says so.
 *
 * Pass `readOnly` (the context's `isReadOnly`): a read-only profile never runs `action`.
 */
export const runMutation = async <T>({
  progressTitle,
  successTitle,
  failureContext,
  environment,
  readOnly = false,
  profileName,
  action,
}: {
  /** e.g. "Processing refund" */
  progressTitle: string;
  /** e.g. "Refunded $12.50"; may depend on the result. */
  successTitle: string | ((result: T) => string);
  /** Completes "Failed to …", e.g. "process refund". */
  failureContext: string;
  environment: Environment;
  /** The active profile is read-only: refuse with a toast instead of running `action`. */
  readOnly?: boolean;
  /** Names the account in the read-only toast. */
  profileName?: string;
  action: () => Promise<T>;
}): Promise<T | undefined> => {
  if (readOnly) {
    await showReadOnlyToast(profileName);
    return undefined;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: `${progressTitle}…` });
  try {
    const result = await action();
    toast.style = Toast.Style.Success;
    toast.title = typeof successTitle === "function" ? successTitle(result) : successTitle;
    return result;
  } catch (error) {
    await toast.hide();
    await handleMutationError(error, failureContext, environment);
    return undefined;
  }
};

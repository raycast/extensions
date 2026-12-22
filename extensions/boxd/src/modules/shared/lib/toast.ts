import { showToast, Toast } from "@raycast/api";
import { getErrorMessage } from "@/modules/shared/lib/error-message";

type RunWithToastFeedbackArgs<T> = Readonly<{
  failureTitle: string;
  getSuccessMessage?: (result: T) => string | undefined;
  progressMessage?: string;
  progressTitle: string;
  successTitle: string;
  task: () => Promise<T>;
}>;

/** Animated progress toast, then success or failure; swallows errors after failure toast. */
export async function runWithToastFeedback<T>(
  args: RunWithToastFeedbackArgs<T>,
): Promise<T | undefined> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: args.progressTitle,
    message: args.progressMessage,
  });

  try {
    const result = await args.task();
    await toast.hide();
    await showToast({
      style: Toast.Style.Success,
      title: args.successTitle,
      message: args.getSuccessMessage?.(result),
    });
    return result;
  } catch (error) {
    await toast.hide();
    await showToast({
      style: Toast.Style.Failure,
      title: args.failureTitle,
      message: getErrorMessage(error),
    });
    return undefined;
  }
}

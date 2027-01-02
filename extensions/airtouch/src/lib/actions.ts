import { showToast, Toast } from "@raycast/api";
import type { SystemState } from "@oscartbeaumont/airtouch";

export interface ControlOutcome {
  verified: boolean;
  state: SystemState;
}

/**
 * Run a control request with a toast that reports confirmed and unconfirmed
 * changes honestly, and return the operation result for cache updates.
 */
export async function runControlAction<T extends ControlOutcome>(
  pendingTitle: string,
  run: () => Promise<T>,
  successTitle: (result: T) => string,
): Promise<T | undefined> {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: pendingTitle,
  });
  try {
    const result = await run();
    if (result.verified) {
      toast.style = Toast.Style.Success;
      toast.title = successTitle(result);
      toast.message = undefined;
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = "Change not confirmed";
      toast.message =
        "The console did not report the requested setting within the verification window.";
    }
    return result;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `${pendingTitle} failed`;
    toast.message = errorMessage(error);
    return undefined;
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

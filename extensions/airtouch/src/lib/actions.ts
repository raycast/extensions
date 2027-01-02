import { launchCommand, showHUD, showToast, Toast } from "@raycast/api";
import type { SystemState } from "@oscartbeaumont/airtouch";

export interface ControlOutcome {
  verified: boolean;
  state: SystemState;
}

type ControlFeedback = "toast" | "hud";

/**
 * Run a control request with feedback that reports confirmed and unconfirmed
 * changes honestly, and return the operation result for cache updates.
 *
 * Foreground views use toasts; menu bar commands use HUDs because toasts are
 * not available in the menu bar session.
 */
export async function runControlAction<T extends ControlOutcome>(
  pendingTitle: string,
  run: () => Promise<T>,
  successTitle: (result: T) => string,
  options: { feedback?: ControlFeedback } = {},
): Promise<T | undefined> {
  if (options.feedback === "hud") {
    try {
      const result = await run();
      await showHUD(
        result.verified
          ? `AirTouch: ${successTitle(result)}`
          : "AirTouch: change not confirmed — check the console",
      );
      return result;
    } catch (error) {
      await showHUD(
        `AirTouch: ${pendingTitle.replace(/…$/, "")} failed — ${errorMessage(error)}`,
      );
      return undefined;
    }
  }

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

/** Launch another command from a menu bar action, reporting failures with a HUD. */
export async function launchCommandWithHud(
  options: Parameters<typeof launchCommand>[0],
): Promise<void> {
  try {
    await launchCommand(options);
  } catch (error) {
    await showHUD(`AirTouch: could not open command — ${errorMessage(error)}`);
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

import { showError } from "@chrismessina/raycast-kit/toast";
import { logger } from "@chrismessina/raycast-logger";
import { launchCommand, LaunchType, showHUD, showToast, Toast } from "@raycast/api";
import { openHeater } from "./config";
import { HEATER_ERROR_MESSAGE, HeaterError } from "./errors";
import type { Heater, OpResult } from "./heater";
import { errorCode } from "./log";

const log = logger.child("[action]");

/** The only launchCommand call site. The menu bar may be disabled, so failure is logged, not shown. */
export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({ name: "menu-bar", type: LaunchType.Background });
  } catch (error) {
    // Exempt from launch-command-caught: a background refresh of our own menu bar fails mostly when it is disabled.
    log.warn("Couldn't refresh the menu bar", { code: errorCode(error) });
  }
}

export async function runAction(opts: {
  progress: string;
  failureTitle: string;
  run: (heater: Heater) => Promise<OpResult>;
  success: (result: OpResult, heater: Heater) => string;
  /** Runs after the success HUD; a returned line is shown as a second HUD. */
  followUp?: (result: OpResult) => Promise<string | undefined>;
}): Promise<void> {
  log.debug("Action started", { action: opts.progress });
  const toast = await showToast({ style: Toast.Style.Animated, title: opts.progress });
  let outcome: { result: OpResult; title: string };
  try {
    outcome = await openHeater(async (heater) => {
      const result = await opts.run(heater);
      return { result, title: opts.success(result, heater) };
    });
  } catch (error) {
    log.error("Action failed", { action: opts.progress, code: errorCode(error) });
    await toast.hide().catch(() => {});
    await showError(error, {
      title: opts.failureTitle,
      message: error instanceof HeaterError ? error.message : HEATER_ERROR_MESSAGE.unreachable,
    });
    return;
  }
  log.debug("Action succeeded", { action: opts.progress, notes: outcome.result.notes });
  await toast.hide().catch(() => {});
  await showHUD([outcome.title, ...outcome.result.notes].join(" · "));
  await refreshMenuBar();
  const note = await opts.followUp?.(outcome.result);
  if (note) {
    await showHUD(note);
    await refreshMenuBar();
  }
}

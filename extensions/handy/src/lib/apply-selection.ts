import { getPreferenceValues, showHUD, showToast, Toast } from "@raycast/api";
import { MenuClickResult } from "./handy";
import { restartHandyAction } from "./restart-handy";

/** Short (toast-sized) reason for each failed live switch. */
const FAILURE_REASONS: Record<Exclude<MenuClickResult, "ok">, string> = {
  "not-running": "Handy isn't running. Restart Handy to apply.",
  "no-permission":
    "Allow Raycast in Device control and data access (Accessibility), or restart Handy.",
  "no-tray": "Handy's menu bar icon is hidden. Show it, or restart Handy.",
  "not-found": "Not found in Handy's menu. Restart Handy to apply.",
  failed: "Couldn't control Handy. Restart Handy to apply.",
};

/**
 * Apply a model/language change to the running Handy app, then persist.
 *
 * Handy does not re-read `settings_store.json` while running, so writing the
 * file before the live switch succeeds would make the next command launch
 * think the new value is already active — blocking retry and the restart
 * fallback. Persist (and mark the UI current) only after the live switch
 * succeeds, or as part of the Restart Handy fallback.
 */
export async function applyLiveOrRestart(options: {
  isCurrent: boolean;
  alreadyActiveMessage: string;
  persist: () => void;
  markCurrent: () => void;
  liveSwitch: () => Promise<MenuClickResult>;
  successMessage: string;
  failureTitle: string;
}): Promise<void> {
  if (options.isCurrent) {
    await showHUD(options.alreadyActiveMessage);
    return;
  }

  const { handyBinaryPath } = getPreferenceValues<Preferences>();
  const result = await options.liveSwitch();
  if (result === "ok") {
    options.persist();
    options.markCurrent();
    await showHUD(options.successMessage);
    return;
  }

  await showToast({
    style: Toast.Style.Failure,
    title: options.failureTitle,
    message: FAILURE_REASONS[result],
    primaryAction: restartHandyAction(
      options.persist,
      handyBinaryPath,
      options.markCurrent,
    ),
  });
}

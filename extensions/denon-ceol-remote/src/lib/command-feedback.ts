import { showFailureToast } from "@raycast/utils";
import { hasHost } from "./setup";
import { refreshMenu } from "./menu-refresh";
import { openExtensionPreferences } from "@raycast/api";
import { finishCommand, volumeMessage } from "./feedback";
import { readVolume, sendShortcutSteps, sendControl } from "./control";
import { DenonCommand, parseVolumeSteps } from "./format";
import { ControlPreferences, getControlPreferences } from "./preferences";

export async function runNoViewCommand(
  command: DenonCommand,
  successTitle: string,
): Promise<void> {
  if (!hasHost()) return openExtensionPreferences();
  try {
    const preferences = await getControlPreferences();
    await sendControl(preferences, command);
    await refreshMenu();
    await finishCommand(successTitle);
  } catch (error) {
    await showFailureToast(error, { title: "Denon command failed" });
  }
}

export async function runVolumeShortcut(direction: 1 | -1, input?: string) {
  if (!hasHost()) return openExtensionPreferences();
  try {
    const step = parseVolumeSteps(direction, input);
    const prefs = await getControlPreferences();
    const isCurrent = await sendShortcutSteps(prefs, step);
    if (isCurrent) await finishVolumeCommand(prefs, isCurrent);
  } catch (error) {
    await showFailureToast(error, { title: "Could not adjust volume" });
  }
}

export async function finishVolumeCommand(
  prefs: ControlPreferences,
  isCurrent?: () => Promise<boolean>,
) {
  const level = await readVolume(prefs).catch(() => null);
  await refreshMenu();
  if (!isCurrent || (await isCurrent()))
    await finishCommand(volumeMessage(level));
}

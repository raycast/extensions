import { showFailureToast } from "@raycast/utils";
import { hasHost } from "./setup";
import { refreshMenu } from "./menu-refresh";
import { openExtensionPreferences, environment } from "@raycast/api";
import { batchGlobalVolume } from "./global-volume";
import { finishCommand, volumeMessage } from "./feedback";
import { readVolume, sendVolumeSteps, sendControl } from "./control";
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
    const receiver = encodeURIComponent(prefs.host) + "-" + prefs.port;
    await batchGlobalVolume(
      environment.supportPath,
      receiver,
      step,
      async (steps) => {
        await sendVolumeSteps(prefs, steps);
        await finishVolumeCommand(prefs);
      },
    );
  } catch (error) {
    await showFailureToast(error, { title: "Could not adjust volume" });
  }
}

export async function finishVolumeCommand(prefs: ControlPreferences) {
  const level = await readVolume(prefs).catch(() => null);
  await refreshMenu();
  await finishCommand(volumeMessage(level));
}

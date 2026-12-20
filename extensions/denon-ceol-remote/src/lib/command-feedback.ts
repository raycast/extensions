import { hasHost } from "./setup";
import { refreshMenu } from "./menu-refresh";
import {
  openExtensionPreferences,
  environment,
  showToast,
  Toast,
} from "@raycast/api";
import { batchGlobalVolume } from "./global-volume";
import { sendVolumeSteps, sendControl } from "./control";
import { DenonCommand } from "./format";
import { getControlPreferences } from "./preferences";

export async function runNoViewCommand(
  command: DenonCommand,
  successTitle: string,
): Promise<void> {
  if (!hasHost()) return openExtensionPreferences();
  try {
    const preferences = await getControlPreferences();
    await sendControl(preferences, command);
    await refreshMenu();
    await showToast({ style: Toast.Style.Success, title: successTitle });
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Denon command failed",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
}

export async function runVolumeShortcut(step: 1 | -1) {
  if (!hasHost()) return openExtensionPreferences();
  try {
    const prefs = await getControlPreferences();
    const receiver = encodeURIComponent(prefs.host) + "-" + prefs.port;
    await batchGlobalVolume(
      environment.supportPath,
      receiver,
      step,
      async (steps) => {
        await sendVolumeSteps(prefs, steps);
        await refreshMenu();
        await showToast(
          Toast.Style.Success,
          `Volume ${steps > 0 ? "+" : ""}${steps} requested`,
        );
      },
    );
  } catch (error) {
    await showToast(
      Toast.Style.Failure,
      "Could not adjust volume",
      error instanceof Error ? error.message : "Check the receiver",
    );
  }
}

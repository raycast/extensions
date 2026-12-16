import { LaunchType, launchCommand, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export function refreshLowPowerMenuBar() {
  void launchCommand({ name: "lowpower-menubar", type: LaunchType.Background }).catch(() => {
    console.debug("Low Power Mode Menu Bar is unavailable.");
  });
}

export async function runPowerModeCommand(changeMode: () => Promise<string>, failureTitle: string): Promise<void> {
  let message: string;
  try {
    message = await changeMode();
  } catch (error) {
    await showFailureToast(error, { title: failureTitle });
    return;
  }

  refreshLowPowerMenuBar();
  await showHUD(message);
}

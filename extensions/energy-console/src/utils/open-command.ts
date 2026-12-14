import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export async function openEnergyCommand(
  name: "device-detail" | "list-devices" | "choose-watched-device",
  title: string,
  device?: string,
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(device ? { arguments: { device } } : {}) });
  } catch (error) {
    await showFailureToast(error, { title: `Could not open ${title}` });
  }
}

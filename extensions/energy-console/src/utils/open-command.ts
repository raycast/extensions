import { LaunchType, launchCommand, showToast, Toast } from "@raycast/api";

export async function openEnergyCommand(
  name: "device-detail" | "list-devices" | "choose-watched-device",
  title: string,
  device?: string,
) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, ...(device ? { arguments: { device } } : {}) });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: `Could not open ${title}`,
      message: "Check that the command is enabled in Raycast Settings.",
    });
  }
}

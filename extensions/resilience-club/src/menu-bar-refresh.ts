import { launchCommand, LaunchType } from "@raycast/api";

export async function refreshMenuBar() {
  await launchCommand({ name: "menu-bar", type: LaunchType.Background }).catch(() => undefined);
}

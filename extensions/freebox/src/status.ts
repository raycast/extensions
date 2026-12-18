import { Icon, launchCommand, LaunchType } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { request } from "./client";
import type { Connection } from "./metrics";

export function useConnection() {
  return usePromise(() => request<Connection>("/connection/"), [], { onError: () => undefined });
}

export async function launch(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could Not Open Command",
      message: "Check that the command is enabled in Raycast Settings.",
    });
  }
}

export const commands = [
  { title: "Network Devices", name: "devices", icon: Icon.Network },
  { title: "Wi-Fi", name: "wifi", icon: Icon.Wifi },
  { title: "Downloads", name: "downloads", icon: Icon.Download },
  { title: "Authorize Freebox", name: "authorize-freebox", icon: Icon.Key },
  { title: "Restart Freebox", name: "reboot", icon: Icon.Power },
];

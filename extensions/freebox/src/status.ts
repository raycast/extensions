import { Icon, launchCommand, LaunchType } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { request } from "./client";
import type { Connection } from "./metrics";

export function useConnection() {
  return usePromise(() => request<Connection>("/connection/"), [], { onError: () => undefined });
}

export function launch(name: string) {
  return launchCommand({ name, type: LaunchType.UserInitiated });
}

export const commands = [
  { title: "Network Devices", name: "devices", icon: Icon.Network },
  { title: "Wi-Fi", name: "wifi", icon: Icon.Wifi },
  { title: "Downloads", name: "downloads", icon: Icon.Download },
  { title: "Authorize Freebox", name: "authorize-freebox", icon: Icon.Key },
  { title: "Restart Freebox", name: "reboot", icon: Icon.Power },
];

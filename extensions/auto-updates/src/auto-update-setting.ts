import { LocalStorage } from "@raycast/api";

const KEY = "auto-update-enabled";

export async function isAutoUpdateEnabled(): Promise<boolean> {
  return (await LocalStorage.getItem<boolean>(KEY)) ?? false;
}

export async function setAutoUpdateEnabled(enabled: boolean): Promise<void> {
  await LocalStorage.setItem(KEY, enabled);
}

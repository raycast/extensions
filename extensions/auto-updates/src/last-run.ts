import { LocalStorage } from "@raycast/api";
import { AutoUpdateRun } from "./updates/auto-update";

const KEY = "last-auto-update";

export async function saveLastRun(run: AutoUpdateRun): Promise<void> {
  await LocalStorage.setItem(KEY, JSON.stringify(run));
}

export async function loadLastRun(): Promise<AutoUpdateRun | undefined> {
  const stored = await LocalStorage.getItem<string>(KEY);
  return stored ? (JSON.parse(stored) as AutoUpdateRun) : undefined;
}

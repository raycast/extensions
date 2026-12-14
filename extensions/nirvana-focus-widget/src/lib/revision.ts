import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";

const key = "nirvana:revision";
// Share a change signal across Raycast workers without persisting task content.
export function revision() {
  return LocalStorage.getItem<string>(key);
}
export async function notifyChange() {
  await LocalStorage.setItem(key, randomUUID()).catch(() => {});
}

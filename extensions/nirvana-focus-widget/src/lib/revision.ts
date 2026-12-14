import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { clearPreviews } from "./preview-cache";

const key = "nirvana:revision";
// Share a change signal across Raycast workers and invalidate list previews.
export function revision() {
  return LocalStorage.getItem<string>(key);
}
export async function notifyChange() {
  clearPreviews();
  await LocalStorage.setItem(key, randomUUID()).catch(() => {});
}

import { Cache, launchCommand, LaunchType } from "@raycast/api";
import type { DenonStatus } from "./format";

const cache = new Cache();
const key = "menu-status";

export function loadMenuStatus(): DenonStatus | null {
  const saved = cache.get(key);
  if (!saved) return null;
  try {
    return JSON.parse(saved);
  } catch {
    return null;
  }
}

export function saveMenuStatus(status: DenonStatus | null) {
  cache.set(key, JSON.stringify(status));
}

export async function refreshMenu(status?: DenonStatus) {
  // Avoid adding a menu icon for users who have never run Menu Bar.
  if (!cache.has(key)) return;
  if (status) saveMenuStatus(status);
  try {
    await launchCommand({
      name: "menu-bar",
      type: LaunchType.Background,
      context: { useSnapshot: Boolean(status) },
    });
  } catch {
    // The menu command may have been disabled since its last run.
  }
}

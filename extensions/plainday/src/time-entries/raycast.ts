// What both commands share: the vault from the extension's settings, the Timer row's subtitle,
// and how a VaultError is shown
import path from "node:path";
import {
  LaunchType,
  LocalStorage,
  environment,
  getPreferenceValues,
  launchCommand,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { LOGIC, Timer, Vault, VaultError } from "./vault";

// The vault from the settings, with the extension's own copy of timeReport.js (assets/, which Raycast
// installs with the extension)
export function vault(): Vault {
  return new Vault(getPreferenceValues<{ vault?: string }>().vault ?? "", path.join(environment.assetsPath, LOGIC));
}

// The Timer row's subtitle for the timer that's running (today's first), or none
export function subtitle(timer: Timer | null): string {
  if (!timer) return "No timer running";
  if (timer.daysAgo > 0) {
    const day = timer.path.split("/").pop()?.replace(/\.md$/, "") ?? "";
    return `⚠ Running since ${day} ${timer.start} · ${timer.task}`;
  }
  // Its start, not the time so far: Raycast refreshes the row once a minute, so that ran behind the widget
  return `⏱ since ${timer.start} · ${timer.task}`;
}

// Refreshes the Timer row's subtitle after a start or stop, without waiting for its next minute
export async function refreshTimer() {
  try {
    await launchCommand({ name: "timer", type: LaunchType.Background, context: { asked: true } });
  } catch {
    // The row catches up on its next run
  }
}

// Whether the Timer row has refreshed by itself or been selected, on this Mac (press.ts)
const REFRESHES = "timer-row-refreshes";
export const rowRefreshes = async () => (await LocalStorage.getItem(REFRESHES)) !== undefined;
export const noteRowRefreshes = () => LocalStorage.setItem(REFRESHES, true);

// Says what went wrong, and takes you where it can be fixed: the settings, or the entry's note
// in Obsidian when its end time has to be typed there
export async function showError(v: Vault, error: unknown) {
  if (error instanceof VaultError) {
    if (error.kind === "settings") {
      await openExtensionPreferences();
      await showHUD(`⚠ ${error.message}`);
      return;
    }
    if (error.kind === "long" && error.timer) await open(v.url(error.timer.path));
    await showHUD(`⚠ ${error.message}`);
    return;
  }
  await showHUD(`⚠ ${error instanceof Error ? error.message : String(error)}`);
}

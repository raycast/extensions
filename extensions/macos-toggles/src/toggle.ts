import { environment, showHUD, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { setTimeout as delay } from "node:timers/promises";
import { readSetting, toggleSetting } from "swift:../swift/setting";

async function toggleAndVerify(command: string, settingsPath: string): Promise<boolean> {
  const expected = await toggleSetting(command);
  if (typeof expected !== "boolean") throw new Error("macOS did not return a setting value.");

  // Each call starts a fresh Swift process. A slow save should retry the read, never the toggle.
  for (const wait of [0, 60, 140, 300]) {
    if (wait) await delay(wait);
    if ((await readSetting(command)) === expected) return expected;
  }
  throw new Error(`macOS did not confirm the change. Check System Settings → ${settingsPath}.`);
}

export function createCommand(label: string, settingsPath: string) {
  return async function Command() {
    let enabled: boolean;
    try {
      enabled = await toggleAndVerify(environment.entryPointName, settingsPath);
    } catch (error) {
      await showFailureToast(error, { title: `Could not confirm ${label}` });
      return;
    }

    const title = `${label} ${enabled ? "On" : "Off"}`;
    try {
      await showHUD(title);
    } catch {
      // Failing to display the HUD does not undo a confirmed change.
      await showToast({ style: Toast.Style.Success, title });
    }
  };
}

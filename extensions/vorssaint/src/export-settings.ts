import { showHUD, showInFinder } from "@raycast/api";
import { homedir } from "os";
import { join } from "path";
import { exportSettings } from "./lib/backup";
import { showFailure } from "./lib/feedback";
import { requireApp } from "./lib/setup";

export default async function main() {
  try {
    const appPath = requireApp();
    const file = await exportSettings(appPath, join(homedir(), "Downloads"));
    await showInFinder(file);
    await showHUD("Settings Exported to Downloads");
  } catch (error) {
    await showFailure("Could Not Export Settings", error);
  }
}

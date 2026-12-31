import { getApplications, open, showHUD } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  editorURL,
  supportsEditor,
  installedKommand,
  type EditorTarget,
} from "./editor";

export const APP_STORE_URL = "https://apps.apple.com/app/kommand/id6752623076";
const execFileAsync = promisify(execFile);

export async function findKommandAppPath(): Promise<string | undefined> {
  return installedKommand(await getApplications());
}

export async function openKommand(): Promise<void> {
  const appPath = await findKommandAppPath();
  await open(appPath ?? APP_STORE_URL);
}

export async function openEditor(target: EditorTarget): Promise<void> {
  const url = editorURL(target);
  if (!url) {
    await showHUD("Switch to an app you want to add a shortcut for");
    return;
  }

  try {
    const path = await findKommandAppPath();
    if (!path) {
      await showHUD("Install Kommand to add shortcuts");
      await open(APP_STORE_URL);
      return;
    }
    const { stdout } = await execFileAsync("/usr/bin/plutil", [
      "-extract",
      "CFBundleShortVersionString",
      "raw",
      join(path, "Contents/Info.plist"),
    ]);
    if (!supportsEditor(stdout.trim())) {
      await showHUD(
        "Update Kommand to 2.2 or later to add shortcuts from Raycast",
      );
      return;
    }
    // Deliver to the same bundle we checked, even if another build owns the scheme.
    await open(url, path);
  } catch (error) {
    console.error("Could not open the Kommand editor", error);
    await showHUD("Could not open the editor. Open Kommand and try again.");
  }
}

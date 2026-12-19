import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { Alert, Clipboard, confirmAlert, open, showHUD } from "@raycast/api";

import { DOWNLOAD_URL } from "../api/config";

const execFileAsync = promisify(execFile);

export async function openPromethee(taskTitle?: string): Promise<void> {
  const title = taskTitle?.trim();
  if (title) await Clipboard.copy(title);

  const opened = await launchApp();
  if (opened) {
    await showHUD(title ? "Copied task title and opened Promethee" : "Opened Promethee");
    return;
  }

  const download = await confirmAlert({
    title: "Promethee Is Not Installed",
    message: title
      ? "The task title is on the clipboard. Install Promethee to start a focus session."
      : "Install Promethee to start a focus session.",
    primaryAction: { title: "Open Download Page" },
    dismissAction: { title: "Cancel", style: Alert.ActionStyle.Cancel },
  });
  if (download) await open(DOWNLOAD_URL);
}

async function launchApp(): Promise<boolean> {
  try {
    await execFileAsync("open", ["-a", "Promethee"]);
    return true;
  } catch {
    // Launch Services did not find the app. Try the usual install locations.
  }
  const path = ["/Applications/Promethee.app", `${homedir()}/Applications/Promethee.app`].find((candidate) =>
    existsSync(candidate)
  );
  if (!path) return false;
  try {
    await open(path);
    return true;
  } catch {
    return false;
  }
}

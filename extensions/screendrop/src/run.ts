import { Toast, closeMainWindow, getApplications, open, showHUD, showToast } from "@raycast/api";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const bundleId = "com.fayazahmed.Screendrop";
const downloadURL = "https://github.com/fayazara/Screendrop/releases/latest";
/** v0.40.0 added `screendrop://`; v0.40.1 stopped it also opening the Library. */
const minimumVersion = "0.40.1";

const execFileAsync = promisify(execFile);

/**
 * Closes Raycast, so it is out of the way before a capture starts, and
 * opens a Screendrop link. Tells the user what to do when it can't.
 */
export async function run(url: string) {
  // Old copies (a download, a debug build) share the bundle ID, so judge by
  // the newest one; that is the one Launch Services opens the link with.
  const apps = (await getApplications()).filter((app) => app.bundleId === bundleId);
  if (apps.length === 0) {
    await showDownloadToast(
      "Screendrop is not installed",
      `Install Screendrop v${minimumVersion} or later to use this command.`,
    );
    return;
  }

  const versions = (await Promise.all(apps.map((app) => installedVersion(app.path)))).filter(
    (version): version is string => version !== undefined,
  );
  const newest = versions.sort((a, b) => compareVersions(b, a))[0];
  if (newest && compareVersions(newest, minimumVersion) < 0) {
    await showDownloadToast(
      `Update Screendrop to v${minimumVersion} or later`,
      `This command needs v${minimumVersion} or later. You have v${newest}.`,
    );
    return;
  }

  await closeMainWindow();
  try {
    await open(url, bundleId);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    await showHUD(`Couldn't open Screendrop. (${reason})`);
  }
}

// Raycast is still open when this shows, so the toast's action can be clicked.
async function showDownloadToast(title: string, message: string) {
  await showToast({
    style: Toast.Style.Failure,
    title,
    message,
    primaryAction: {
      title: "Download Screendrop",
      onAction: () => open(downloadURL),
    },
  });
}

/** The app's CFBundleShortVersionString, or undefined if it can't be read. */
async function installedVersion(appPath: string): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync("/usr/bin/plutil", [
      "-extract",
      "CFBundleShortVersionString",
      "raw",
      "-o",
      "-",
      join(appPath, "Contents", "Info.plist"),
    ]);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Negative when `a` is older than `b`, zero when equal, positive when newer. */
function compareVersions(a: string, b: string): number {
  const aParts = a.split(".").map((part) => parseInt(part, 10) || 0);
  const bParts = b.split(".").map((part) => parseInt(part, 10) || 0);
  for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
    const difference = (aParts[i] ?? 0) - (bParts[i] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

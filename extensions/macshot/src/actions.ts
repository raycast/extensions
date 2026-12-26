import { closeMainWindow, getApplications, open, PopToRootType, showHUD, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { offerToInstallMacShot } from "./install";

const execFileAsync = promisify(execFile);
const macShotBundleIdentifier = "com.sw33tlie.macshot.macshot";
const launchTimeoutMilliseconds = 10_000;
const pollIntervalMilliseconds = 100;
const launchSettleMilliseconds = 250;

// These open a macshot window to work in, so macshot should come to the front.
const foregroundActions = new Set(["edit", "history", "settings"]);

class MacShotNotInstalledError extends Error {}

export async function openMacShot(action: string, title: string, parameters: Record<string, string> = {}) {
  try {
    await ensureMacShotIsRunning();
    await closeRaycast();
    const query = new URLSearchParams(parameters).toString();
    await openMacShotUrl(`macshot://${action}${query ? `?${query}` : ""}`, foregroundActions.has(action));
  } catch (error) {
    // Lowercase the words but not acronyms, as in "Could not capture OCR".
    await showMacShotError(`Could not ${title.replace(/\b[A-Z][a-z]+/g, (word) => word.toLowerCase())}`, error);
  }
}

async function openMacShotUrl(url: string, inForeground: boolean) {
  if (inForeground) {
    await open(url);
    return;
  }
  // macshot returns focus to whichever app was active when a capture starts. Activating macshot
  // to deliver the URL would make that macshot itself, so deliver it in the background.
  await execFileAsync("/usr/bin/open", ["-g", url]);
}

export async function stopMacShotRecording() {
  // Launching macshot just to stop a recording that can't exist would be pointless.
  if (!(await isMacShotRunning())) {
    await showHUD("macshot isn't running");
    return;
  }
  await openMacShot("stop-recording", "Stop Recording");
}

export async function openFilesInMacShot(paths: string[]): Promise<boolean> {
  try {
    await ensureMacShotIsInstalled();
    await Promise.all(paths.map((path) => open(path, macShotBundleIdentifier)));
    return true;
  } catch (error) {
    await showMacShotError("Could not open in macshot", error);
    return false;
  }
}

export async function closeAfterOpening(skippedCount: number) {
  await closeRaycast();
  if (skippedCount > 0) {
    await showHUD(`Skipped ${skippedCount} unsupported ${skippedCount === 1 ? "item" : "items"}`);
  }
}

async function closeRaycast() {
  await closeMainWindow({
    clearRootSearch: true,
    popToRootType: PopToRootType.Immediate,
  });
}

async function showMacShotError(title: string, error: unknown) {
  if (error instanceof MacShotNotInstalledError) {
    await offerToInstallMacShot(isMacShotInstalled);
    return;
  }

  await showToast({
    style: Toast.Style.Failure,
    title,
    message: error instanceof Error ? error.message : String(error),
  });
}

async function ensureMacShotIsInstalled() {
  if (!(await isMacShotInstalled())) {
    throw new MacShotNotInstalledError();
  }
}

export async function isMacShotInstalled() {
  const applications = await getApplications();
  return applications.some((application) => application.bundleId === macShotBundleIdentifier);
}

async function ensureMacShotIsRunning() {
  // Checked first so the common case doesn't pay for listing every application.
  if (await isMacShotRunning()) {
    return;
  }

  await ensureMacShotIsInstalled();
  // In the background for the same reason as in openMacShotUrl.
  await execFileAsync("/usr/bin/open", ["-g", "-b", macShotBundleIdentifier]);
  await waitForMacShot();
  await sleep(launchSettleMilliseconds);
}

async function isMacShotRunning() {
  try {
    await execFileAsync("/usr/bin/pgrep", ["-x", "macshot"]);
    return true;
  } catch {
    return false;
  }
}

async function waitForMacShot() {
  const startedAt = Date.now();

  while (Date.now() - startedAt < launchTimeoutMilliseconds) {
    if (await isMacShotRunning()) {
      return;
    }

    await sleep(pollIntervalMilliseconds);
  }

  throw new Error(`macshot did not start within ${launchTimeoutMilliseconds / 1000} seconds.`);
}

async function sleep(milliseconds: number) {
  await new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

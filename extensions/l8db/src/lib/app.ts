import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import {
  closeMainWindow,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { errorMessage, findBinary } from "./binary";

const run = promisify(execFile);

export function binary(): string | null {
  return findBinary(getPreferenceValues<Preferences>().binaryPath);
}

export function cli(file: string, args: string[]) {
  return run(file, args, { timeout: 60_000 });
}

function launch(file: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

export async function runAppAction(argument: string) {
  const file = binary();
  if (!file) {
    await showToast({
      style: Toast.Style.Failure,
      title: "l8db Not Found",
      message: "Install l8db or set the binary path.",
      primaryAction: { title: "Open Extension Preferences", onAction: openExtensionPreferences },
    });
    return;
  }
  try {
    await launch(file, [argument]);
    await closeMainWindow({ clearRootSearch: true });
  } catch (error) {
    await showFailureToast(errorMessage(error), { title: "Could Not Reach l8db" });
  }
}

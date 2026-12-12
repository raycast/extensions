import { getSelectedFinderItems, launchCommand, LaunchType, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "node:path";
import { findAdb } from "./lib/adb";
import { errorMessage } from "./lib/exec";
import { defaultDevice, loadState } from "./lib/storage";
import { installOnDevice, isApk } from "./lib/device";

export interface AndroidDevicesContext {
  /** Open straight into the APK file picker for the default device. */
  pickApk?: boolean;
}

async function openAndroidDevices(context: AndroidDevicesContext = {}) {
  await launchCommand({ name: "android-devices", type: LaunchType.UserInitiated, context }).catch((error) =>
    showFailureToast(error, { title: "Could Not Open Android Devices" }),
  );
}

async function finderSelection(): Promise<string[]> {
  try {
    return (await getSelectedFinderItems()).map((item) => item.path);
  } catch {
    // Finder isn't the frontmost app: treat it as "nothing selected".
    return [];
  }
}

export default async function Command() {
  try {
    await run();
  } catch (error) {
    await showFailureToast(error, { title: "Could Not Install APK" });
  }
}

async function run() {
  const selection = await finderSelection();
  const apks = selection.filter(isApk);
  const skipped = selection.filter((file) => !isApk(file)).map((file) => path.basename(file));

  let adb: string | undefined;
  try {
    adb = findAdb();
  } catch (error) {
    await showFailureToast(error, {
      title: "ADB not found",
      message: errorMessage(error),
      primaryAction: { title: "Open Extension Preferences", onAction: () => openExtensionPreferences() },
    });
    return;
  }

  const entry = defaultDevice(await loadState());
  if (!adb || !entry) {
    // First run (or nothing chosen yet): the Android Devices command walks through ADB and device setup.
    await openAndroidDevices();
    return;
  }

  if (apks.length === 0) {
    // Nothing (or no APK) selected in Finder: let the user choose files instead.
    await openAndroidDevices({ pickApk: true });
    return;
  }

  await installOnDevice(adb, entry, apks, { skipped, reportSuccess: "hud" });
}

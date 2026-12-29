import { getPreferenceValues } from "@raycast/api";
import { focus_app } from "rust:../rust";
import { isWindows, run } from "./env";

export async function openApp() {
  const { openWithApp } = getPreferenceValues<Preferences>();
  if (!openWithApp) {
    throw new Error("No app selected");
  }
  if (isWindows) {
    const launchTarget = openWithApp.windowsAppId ? `shell:AppsFolder\\${openWithApp.windowsAppId}` : openWithApp.path;
    await focus_app(openWithApp.path, launchTarget, openWithApp.name);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    run("open", ["-a", openWithApp.name], (error, _, stderr) => {
      if (error || stderr) return reject(error?.message ?? stderr);
      return resolve();
    });
  });
}

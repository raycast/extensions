import { closeMainWindow, open, showHUD, getApplications } from "@raycast/api";
import { execFile } from "child_process";

/** Sends a tily:// command without bringing Tily to the front (`open -g`), so the window you were
 *  working in stays the focused one and is the one that gets snapped. */
export async function tily(path: string, hud?: string) {
  const apps = await getApplications();
  if (!apps.some((a) => a.bundleId === "com.superpigstudio.tily")) {
    await showHUD("Tily isn't installed — get it at tily.superpig.app");
    await open("https://tily.superpig.app/");
    return;
  }
  await closeMainWindow();
  await new Promise<void>((resolve) => execFile("/usr/bin/open", ["-g", `tily://${path}`], () => resolve()));
  if (hud) await showHUD(hud);
}

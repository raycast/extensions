// Opening connections in the NothingTable app through its URL scheme:
// nothingtable://connect?id=<connection id>[&window=new] (the app has it from version 0.1.26).

import { open, showToast, Toast } from "@raycast/api";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** The first NothingTable version that opens nothingtable://connect links. */
const CONNECT_SINCE = [0, 1, 26];

export function appPath(): string | null {
  const places = ["/Applications/NothingTable.app", path.join(os.homedir(), "Applications/NothingTable.app")];
  return places.find((p) => fs.existsSync(p)) ?? null;
}

/** The installed app's version, from its Info.plist; null when it can't be told. */
export function appVersion(app = appPath()): number[] | null {
  if (!app) return null;
  try {
    const plist = fs.readFileSync(path.join(app, "Contents/Info.plist"), "utf8");
    const m = plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
    return m ? m[1].split(".").map((n) => parseInt(n, 10) || 0) : null;
  } catch {
    return null;
  }
}

function atLeast(v: number[], min: number[]): boolean {
  for (let i = 0; i < min.length; i++) {
    if ((v[i] ?? 0) !== min[i]) return (v[i] ?? 0) > min[i];
  }
  return true;
}

export function connectUrl(id: string, newWindow: boolean): string {
  return `nothingtable://connect?id=${encodeURIComponent(id)}${newWindow ? "&window=new" : ""}`;
}

/** Opens a connection; with an app too old for the link, opens the app and says why. */
export async function openConnection(id: string, newWindow: boolean): Promise<boolean> {
  const app = appPath();
  const version = appVersion(app);
  if (app && version && !atLeast(version, CONNECT_SINCE)) {
    await open(app);
    await showToast({
      style: Toast.Style.Failure,
      title: "Update NothingTable",
      message: `Version ${CONNECT_SINCE.join(".")} or later opens connections from Raycast; this Mac has ${version.join(".")}.`,
    });
    return false;
  }
  await open(connectUrl(id, newWindow));
  return true;
}

export async function openApp(): Promise<void> {
  const app = appPath();
  if (app) await open(app);
  else
    await showToast({
      style: Toast.Style.Failure,
      title: "NothingTable is not installed",
      message: "Download it from nothingtable.com.",
    });
}

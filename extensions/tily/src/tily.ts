import { closeMainWindow, getApplications, open, showHUD } from "@raycast/api";
import { execFile } from "child_process";

const BUNDLE_ID = "com.superpigstudio.tily";

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(command, args, (error, stdout) => (error ? reject(error) : resolve(stdout))),
  );
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Sends a tily:// command without bringing Tily to the front (`open -g`), so the window you were
 *  working in stays the focused one and is the one that gets snapped. The HUD is shown only after
 *  macOS has handed the command to Tily; any failure is reported instead. */
export async function tily(path: string, hud?: string): Promise<void> {
  try {
    const apps = await getApplications();
    if (!apps.some((a) => a.bundleId === BUNDLE_ID)) {
      await showHUD("Tily isn't installed — get it at tily.superpig.app");
      await open("https://tily.superpig.app/");
      return;
    }
    await closeMainWindow();
    await run("/usr/bin/open", ["-g", `tily://${path}`]);
    if (hud) await showHUD(hud);
  } catch (error) {
    await showHUD(`Couldn't reach Tily: ${message(error)}`);
  }
}

/** Names of the layouts saved in Tily (read from its preferences). Empty if none or unreadable. */
export async function savedLayoutNames(): Promise<string[]> {
  try {
    const plist = await run("/usr/bin/defaults", ["export", BUNDLE_ID, "-"]);
    const match = plist.match(/<key>savedLayouts<\/key>\s*<data>([\s\S]*?)<\/data>/);
    if (!match) return [];
    const layouts: unknown = JSON.parse(Buffer.from(match[1].replace(/\s+/g, ""), "base64").toString("utf8"));
    if (!Array.isArray(layouts)) return [];
    return layouts
      .map((l) => (l && typeof l === "object" && "name" in l ? String((l as { name: unknown }).name) : ""))
      .filter((n) => n.length > 0);
  } catch {
    return [];
  }
}

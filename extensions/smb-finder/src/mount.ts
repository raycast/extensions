import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { promisify } from "node:util";
import { showToast, Toast } from "@raycast/api";

import { appleScriptString, displayUrl, localPathFor, parseSmbMounts } from "./lib";

const execFileAsync = promisify(execFile);

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function smbMounts() {
  const { stdout } = await execFileAsync("/sbin/mount", [], { timeout: 10_000 });
  return parseSmbMounts(stdout);
}

/**
 * Where a file or folder of a source is on this Mac. The share's real mount point comes from
 * `mount` (it can be /Volumes/name-1 if another volume took the name); if it isn't mounted, it's
 * mounted first (macOS uses the login saved for that share). `fallback` (the server's mountPath) is a last resort.
 */
export async function localPath(
  sourceName: string,
  smbUrl: string | null,
  relPath: string,
  fallback?: string | null,
): Promise<string> {
  if (smbUrl) {
    let path = localPathFor(await smbMounts(), smbUrl, relPath);
    if (!path) {
      const toast = await showToast({ style: Toast.Style.Animated, title: `Mounting ${displayUrl(smbUrl)}…` });
      try {
        await execFileAsync("osascript", ["-e", `mount volume ${appleScriptString(smbUrl)}`], { timeout: 60_000 });
      } finally {
        await toast.hide();
      }
      path = localPathFor(await smbMounts(), smbUrl, relPath);
    }
    if (path) {
      if (await exists(path)) return path;
      throw new Error(`Not found: ${path} (moved or deleted since the last scan?)`);
    }
  }
  if (fallback && (await exists(fallback))) return fallback;
  throw new Error(
    smbUrl
      ? `Couldn't find where macOS mounted ${displayUrl(smbUrl)}: open it once in Finder (⌘K) and try again`
      : `Can't tell how this Mac reaches source "${sourceName}": set its share URL on the server (SMB_URL_<NAME> or smb_url)`,
  );
}

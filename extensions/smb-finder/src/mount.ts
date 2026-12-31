import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { promisify } from "node:util";
import { showToast, Toast } from "@raycast/api";

import {
  appleScriptString,
  displayUrl,
  joinInside,
  localPathFor,
  parseSmbMounts,
  redactCredentials,
  splitSmbUrl,
} from "./lib";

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

/** `mount volume` with the login macOS saved for the share. Errors never repeat the URL's password. */
async function mountShare(smbUrl: string) {
  const toast = await showToast({ style: Toast.Style.Animated, title: `Mounting ${displayUrl(smbUrl)}…` });
  try {
    await execFileAsync("osascript", ["-e", `mount volume ${appleScriptString(smbUrl)}`], { timeout: 60_000 });
  } catch (error) {
    // Node's message starts with the whole command line, URL included; keep only osascript's own words.
    const stderr = (error as { stderr?: unknown }).stderr;
    const reason = typeof stderr === "string" && stderr.trim() ? stderr.trim() : "timed out or was cancelled";
    throw new Error(`Couldn't mount ${displayUrl(smbUrl)}: ${redactCredentials(reason)}`);
  } finally {
    await toast.hide();
  }
}

/**
 * Where a file or folder of a source is on this Mac. The share's real mount point comes from
 * `mount` (it can be /Volumes/name-1 if another volume took the name); if it isn't mounted, it's
 * mounted first (macOS uses the login saved for that share). `mountRoot` (the server's idea of
 * where the share is mounted) is a last resort. The result never leaves the share.
 */
export async function localPath(
  sourceName: string,
  smbUrl: string | null,
  relPath: string,
  mountRoot?: string | null,
): Promise<string> {
  if (smbUrl) {
    if (!splitSmbUrl(smbUrl)) {
      throw new Error(
        `Source "${sourceName}" has a share URL that isn't smb://host/share (${displayUrl(smbUrl)}): fix SMB_URL_<NAME> or smb_url on the server`,
      );
    }
    let path = localPathFor(await smbMounts(), smbUrl, relPath);
    if (!path) {
      await mountShare(smbUrl);
      path = localPathFor(await smbMounts(), smbUrl, relPath);
    }
    if (path) {
      if (await exists(path)) return path;
      throw new Error(`Not found: ${path} (moved or deleted since the last scan?)`);
    }
  }
  if (mountRoot?.startsWith("/")) {
    const fallback = joinInside(mountRoot, relPath);
    if (await exists(fallback)) return fallback;
  }
  throw new Error(
    smbUrl
      ? `Couldn't find where macOS mounted ${displayUrl(smbUrl)}: open it once in Finder (⌘K) and try again`
      : `Can't tell how this Mac reaches source "${sourceName}": set its share URL on the server (SMB_URL_<NAME> or smb_url)`,
  );
}

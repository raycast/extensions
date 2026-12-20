import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";

// A file downloaded straight from a link is marked as downloaded from the internet, as a browser marks it, so the
// system's own checks (Gatekeeper on macOS, SmartScreen and Office's Protected View on Windows) treat it as they treat
// a browser's download. Best effort: a mark that cannot be set never fails the download. Worker-safe.

const XATTR = "/usr/bin/xattr";
const MARK_TIMEOUT_MS = 5000;

/**
 * The `com.apple.quarantine` value: flags, the time in hex seconds, the agent, an id. `0081` is what Safari- and
 * Firefox-family browsers write for a fresh download.
 */
export function quarantineValue(now: number = Date.now(), id: string = randomUUID()): string {
  return `0081;${Math.floor(now / 1000).toString(16)};The Downloader;${id.toUpperCase()}`;
}

/** The `Zone.Identifier` stream Windows reads: zone 3 is the internet. */
export function zoneIdentifier(url: string): string {
  // The address is only written when it is a plain one-line http(s) link.
  const host = /^https?:\/\/[^\s]+$/i.test(url) ? `HostUrl=${url}\r\n` : "";
  return `[ZoneTransfer]\r\nZoneId=3\r\n${host}`;
}

/** Mark `file` as downloaded from `url`. Resolves whether or not the mark could be set. */
export async function markDownloaded(file: string, url: string, platform: NodeJS.Platform = process.platform) {
  try {
    if (platform === "darwin") {
      await new Promise<void>((resolve) => {
        execFile(XATTR, ["-w", "com.apple.quarantine", quarantineValue(), file], { timeout: MARK_TIMEOUT_MS }, () =>
          resolve(),
        );
      });
    } else if (platform === "win32") {
      await fs.promises.writeFile(`${file}:Zone.Identifier`, zoneIdentifier(url));
    }
  } catch {
    /* a volume without extended attributes or streams: the file is saved all the same */
  }
}

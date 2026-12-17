import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export type MountedShare = { share: string; mountPoint: string };

// One `mount` line: "//user@host/share on /Volumes/share (smbfs, nodev, nosuid, mounted by user)"
const MOUNT_LINE = /^\/\/(?:[^@\s]*@)?([^/\s]+)\/(\S+) on (.+) \(([^)]*)\)$/;

// "nas.local.", "NAS" and "NAS._smb._tcp.local." (the Finder Bonjour form) compare equal to "nas"; an IP address only equals itself
function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/^smb:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^([^:]*):\d+$/, "$1") // a port, but not the colons of an IPv6 address
    .replace(/\.$/, "")
    .replace(/\._smb\._tcp\.local$/, "")
    .replace(/\.local$/, "");
}

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// SMB shares of `host` that Finder shows; hidden mounts (nobrowse, such as Time Machine) are left out.
// Shares are matched by the name or address in the Domain / IP preference: a share mounted under another
// name for the same server (such as the Finder Bonjour name when the preference holds an IP address) is not listed.
function parseMountedShares(output: string, host: string): MountedShare[] {
  const target = normalizeHost(host);
  if (!target) return [];
  const shares: MountedShare[] = [];
  for (const line of output.split("\n")) {
    const match = line.trim().match(MOUNT_LINE);
    if (!match) continue;
    const [, source, share, mountPoint, options] = match;
    const flags = options.split(",").map((flag) => flag.trim());
    if (flags[0] !== "smbfs" || flags.includes("nobrowse") || normalizeHost(source) !== target) continue;
    shares.push({ share: decode(share), mountPoint });
  }
  return shares.sort((a, b) => a.share.localeCompare(b.share));
}

// Reads the local mount table only; it never contacts the server
export async function readMountedShares(host: string): Promise<MountedShare[]> {
  const { stdout } = await run("/sbin/mount", ["-t", "smbfs"], { timeout: 5000 });
  return parseMountedShares(stdout, host);
}

// Same command as "Unmount" in List Network Drive, without force
export async function unmountShare(mountPoint: string): Promise<void> {
  await run("/usr/sbin/diskutil", ["unmount", mountPoint], { timeout: 20000 });
}

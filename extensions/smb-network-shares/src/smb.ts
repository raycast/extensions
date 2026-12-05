import { spawn } from "child_process";
import { environment } from "@raycast/api";
import { join } from "path";
import { hostMatchesHint } from "./server-match";

function execFile(
  cmd: string,
  args: string[],
  timeoutMs = 20000,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGTERM"), timeoutMs);
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const SKIP_SHARES = new Set([
  "IPC$",
  "ADMIN$",
  "PRINT$",
  "C$",
  "D$",
  "E$",
  "F$",
  "NETLOGON",
  "SYSVOL",
  "HOMES",
  "HOME",
  "PRINTERS",
  "#RECYCLE",
]);

export function isUserDiskShare(name: string): boolean {
  if (!name || name === "Share" || name === "----") return false;
  if (name.endsWith("$")) return false;
  return !SKIP_SHARES.has(name.toUpperCase());
}

function parseDiskShares(stdout: string): string[] {
  const shares: string[] = [];
  for (const line of stdout.split("\n")) {
    const m = line.match(/^(\S+)\s+Disk(?:\s|$)/i);
    if (!m) continue;
    const name = m[1];
    if (isUserDiskShare(name)) shares.push(name);
  }
  return [...new Set(shares)];
}

/**
 * List SMB Disk shares using macOS's existing SMB credentials. Passwords are never
 * passed through the extension or exposed in a child-process argument list.
 */
export async function listShares(host: string, username: string): Promise<{ shares: string[]; error?: string }> {
  const tryAuth = async (auth: string) => execFile("/usr/bin/smbutil", ["view", "-N", auth], 25000);

  const keychainAuth = `//${username}@${host}`;
  const { stdout, stderr, code } = await tryAuth(keychainAuth);

  if (code !== 0) {
    const msg = (stderr || stdout || `smbutil exit ${code}`).trim().split("\n").slice(-2).join(" ");
    return {
      shares: [],
      error:
        `macOS could not list shares. Use Sign in with macOS in Setup, choose to remember the password, then retry. ${msg}`
          .trim()
          .slice(0, 280),
    };
  }
  return { shares: parseDiskShares(stdout) };
}

/** Try several hostnames until listing succeeds. */
export async function listSharesWithFallback(
  hosts: string[],
  username: string,
): Promise<{ shares: string[]; hostUsed?: string; error?: string }> {
  let lastError: string | undefined;
  for (const host of hosts) {
    const { shares, error } = await listShares(host, username);
    if (shares.length > 0) return { shares, hostUsed: host };
    if (error) lastError = error;
    // Empty list with no error is unusual but treat as success
    if (!error) return { shares, hostUsed: host };
  }
  return { shares: [], error: lastError || "Failed to list shares" };
}

export async function canReach(host: string): Promise<boolean> {
  // ICMP may be blocked on VPNs; SMB/TCP 445 is the capability we need to test.
  const nc = await execFile("/usr/bin/nc", ["-z", "-G", "1", host, "445"], 2000);
  return nc.code === 0;
}

export type MountRecord = {
  source: string;
  volumePath: string;
  share: string;
  hostHint: string;
};

function shareNameFromVolumePath(volumePath: string): string {
  return volumePath.replace(/^\/Volumes\//, "").replace(/-\d+$/, "");
}

function shareNamesMatch(mount: MountRecord, share: string): boolean {
  const want = share.toLowerCase();
  const fromVol = shareNameFromVolumePath(mount.volumePath).toLowerCase();
  if (fromVol === want) return true;
  // macOS duplicate mount points only: Share-1, Share-2 (not Media vs Media-Backup)
  if (new RegExp(`^${escapeRegex(want)}-\\d+$`).test(fromVol)) return true;
  const src = decodeURIComponent(mount.source).toLowerCase();
  const pathShare = src.split("/").pop() || "";
  return pathShare === want;
}

export async function listSmbMounts(): Promise<MountRecord[]> {
  const { stdout } = await execFile("/sbin/mount", [], 5000);
  const records: MountRecord[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.includes("smbfs")) continue;
    if (line.includes("/.timemachine/")) continue;
    const m = line.match(/^(\S+)\s+on\s+(\/Volumes\/.+?)\s+\(smbfs/);
    if (!m) continue;
    const source = decodeURIComponent(m[1]);
    const volumePath = m[2];
    const share = shareNameFromVolumePath(volumePath);
    let hostHint = "";
    const hm = source.match(/@([^/]+)\//) || source.match(/^\/\/([^/]+)\//);
    if (hm) hostHint = hm[1].toLowerCase();
    records.push({ source, volumePath, share, hostHint });
  }
  return records;
}

/** Host-aware already-mounted check (same share name on two NAS stays distinct). */
export function isShareMounted(mounts: MountRecord[], hosts: string[], share: string): MountRecord | undefined {
  return mounts.find((m) => {
    if (!shareNamesMatch(m, share)) return false;
    if (!m.hostHint) {
      return shareNameFromVolumePath(m.volumePath).toLowerCase() === share.toLowerCase() && hosts.length === 0;
    }
    return hostMatchesHint(m.hostHint, hosts);
  });
}

export async function mountShare(
  username: string,
  host: string,
  share?: string,
): Promise<{ ok: boolean; error?: string }> {
  const path = share ? `/${encodeURIComponent(share)}` : "";
  const url = `smb://${host}${path}`;
  const helper = join(environment.assetsPath, "netfs-mount");
  const { stderr, stdout, code } = await execFile(helper, [url, username], 180000);

  if (code !== 0) {
    let helperMessage = stdout.trim();
    try {
      helperMessage = JSON.parse(stdout).message || helperMessage;
    } catch {
      // Keep the raw helper output for launch failures or malformed responses.
    }
    const err = (stderr || helperMessage || "").trim();
    const low = err.toLowerCase();
    if (low.includes("auth") || low.includes("password") || low.includes("login") || low.includes("user canceled")) {
      return {
        ok: false,
        error:
          "Sign-in failed or was canceled. Authenticate with macOS and choose to remember the password, then retry.",
      };
    }
    return { ok: false, error: err.slice(0, 120) || "mount failed" };
  }

  return { ok: true };
}

export async function unmountVolume(volumePath: string): Promise<boolean> {
  const { stdout, code } = await execFile("/usr/sbin/diskutil", ["unmount", volumePath], 30000);
  return code === 0 || stdout.includes("Unmount successful");
}

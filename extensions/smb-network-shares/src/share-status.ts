import { spawn } from "child_process";
import { connectionHostsForServer, mountHostHintsForServer } from "./config";
import { orderedReachableHosts } from "./mount-runner";
import { MountRecord, canReach, isShareMounted } from "./smb";
import { SmbServer } from "./types";

function execFile(
  cmd: string,
  args: string[],
  timeoutMs = 5000,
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
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ stdout, stderr: error.message, code: 1 });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code: code ?? 1 });
    });
  });
}

export type ServerReachability = {
  online: boolean;
  hostUsed?: string;
  ip?: string;
};

export async function resolveHostIp(host: string): Promise<string | undefined> {
  const { stdout, code } = await execFile("/usr/bin/dscacheutil", ["-q", "host", "-a", "name", host], 4000);
  if (code !== 0) return undefined;
  for (const line of stdout.split("\n")) {
    const m = line.match(/^\s*ip_address:\s*(\S+)/i);
    if (m) return m[1];
  }
  return undefined;
}

export async function serverReachability(server: SmbServer): Promise<ServerReachability> {
  const hosts = connectionHostsForServer(server);
  const reachable = await orderedReachableHosts(hosts);
  const hostUsed = reachable[0];
  if (!hostUsed) return { online: false };
  const ip = await resolveHostIp(hostUsed);
  return { online: true, hostUsed, ip };
}

export async function hostReachability(host: string): Promise<ServerReachability> {
  if (!(await canReach(host))) return { online: false };
  const ip = await resolveHostIp(host);
  return { online: true, hostUsed: host, ip };
}

export function mountedShareCounts(server: SmbServer, mounts: MountRecord[]): { mounted: number; total: number } {
  const hosts = mountHostHintsForServer(server);
  const total = server.shares.length;
  let mounted = 0;
  for (const share of server.shares) {
    if (isShareMounted(mounts, hosts, share)) mounted += 1;
  }
  return { mounted, total };
}

export type DiskUsage = {
  freeBytes: number;
  totalBytes: number;
};

/** Parse `df -k` for a mounted volume path. */
export async function volumeDiskUsage(volumePath: string): Promise<DiskUsage | undefined> {
  const { stdout, code } = await execFile("/bin/df", ["-k", volumePath], 4000);
  if (code !== 0) return undefined;
  const lines = stdout.trim().split("\n");
  if (lines.length < 2) return undefined;
  const parts = lines[lines.length - 1].split(/\s+/);
  // Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on
  if (parts.length < 4) return undefined;
  const totalK = Number(parts[1]);
  const availK = Number(parts[3]);
  if (!Number.isFinite(totalK) || !Number.isFinite(availK)) return undefined;
  return { freeBytes: availK * 1024, totalBytes: totalK * 1024 };
}

export function formatBytes(n: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  const digits = i === 0 ? 0 : v >= 10 ? 0 : 1;
  return `${v.toFixed(digits)} ${units[i]}`;
}

export function formatDiskUsage(usage: DiskUsage): string {
  return `${formatBytes(usage.freeBytes)} free / ${formatBytes(usage.totalBytes)}`;
}

import { execFile } from "child_process";
import path from "path";
import { isProcessAlive } from "@/lib/fs-utils";
import { isWindows } from "@/lib/platform";

/** What identifies the process a run started, beyond its pid (pids are reused). */
export interface ProcessIdentity {
  pid: number;
  /** POSIX: the start time printed by `ps -o lstart=`. */
  startedAt?: string;
  /** POSIX: `startedAt` was printed in UTC (Unharnessed's session leases), not local time. */
  utc?: boolean;
  /** Windows: the executable's file name, as `tasklist` prints it. */
  image?: string;
}

function run(file: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true, timeout: 5000, env }, (error, stdout) => resolve(error ? "" : stdout));
  });
}

/** `ps -o lstart=` for a pid, whitespace collapsed; in UTC when asked, as Unharnessed records it. */
async function posixStartTime(pid: number, utc = false): Promise<string | undefined> {
  const env = utc ? { ...process.env, TZ: "UTC", LC_ALL: "C" } : undefined;
  const out = (await run("ps", ["-o", "lstart=", "-p", String(pid)], env)).replace(/\s+/g, " ").trim();
  return out || undefined;
}

async function windowsImage(pid: number): Promise<string | undefined> {
  const out = (await run("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"])).trim();
  const match = /^"([^"]+)","(\d+)"/.exec(out);
  return match && Number(match[2]) === pid ? match[1] : undefined;
}

/** Records the identity of a process just started from `executable`. */
export async function captureIdentity(pid: number, executable: string): Promise<ProcessIdentity> {
  if (isWindows) return { pid, image: path.basename(executable) };
  // UTC, so a clock or time-zone change between start and check can't fake a different process.
  return { pid, startedAt: await posixStartTime(pid, true), utc: true };
}

/** True only when the process is alive and is still the one the run started. */
export async function isSameProcess(identity: ProcessIdentity | undefined): Promise<boolean> {
  if (!identity || !isProcessAlive(identity.pid)) return false;
  if (isWindows) {
    if (!identity.image) return true;
    const image = await windowsImage(identity.pid);
    return Boolean(image && image.toLowerCase() === identity.image.toLowerCase());
  }
  if (!identity.startedAt) return true;
  return (await posixStartTime(identity.pid, identity.utc)) === identity.startedAt.replace(/\s+/g, " ").trim();
}

/**
 * POSIX: the process groups of every descendant of `rootPid`. The agent starts background jobs
 * in groups of their own, so signalling the run's group alone would leave them running.
 */
export async function descendantGroups(rootPid: number): Promise<number[]> {
  const table = await run("ps", ["-axo", "pid=,ppid=,pgid="]);
  const children = new Map<number, { pid: number; pgid: number }[]>();
  for (const line of table.split("\n")) {
    const [pid, ppid, pgid] = line.trim().split(/\s+/).map(Number);
    if (!pid || !Number.isFinite(ppid) || !pgid) continue;
    children.set(ppid, [...(children.get(ppid) ?? []), { pid, pgid }]);
  }
  const groups = new Set<number>();
  const queue = [rootPid];
  const seen = new Set<number>();
  while (queue.length) {
    const parent = queue.shift() as number;
    if (seen.has(parent)) continue;
    seen.add(parent);
    for (const child of children.get(parent) ?? []) {
      groups.add(child.pgid);
      queue.push(child.pid);
    }
  }
  return [...groups];
}

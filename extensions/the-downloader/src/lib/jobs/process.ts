import { execFile } from "node:child_process";
import { KILL_GRACE_MS, killProcessGroup, killProcessTree, processGroupAlive, waitForGroupGone } from "../run.js";
import type { ProcessRef } from "./files.js";

// This module ends up in the worker bundle, so it reaches nothing from Raycast or React. It is the only code allowed to
// signal a process by pid, and only after proving the pid still names the process that was recorded: pids are reused,
// and a stale pid in a job's state file could otherwise end a stranger's process. On POSIX the start time comes from
// `ps -o lstart`, which has one-second resolution.

// A cold PowerShell start alone can take longer than five seconds.
const LOOKUP_TIMEOUT_MS = process.platform === "win32" ? 15_000 : 5_000;
const EXIT_POLL_MS = 100;

export type Identity = "same" | "different" | "unknown";

function isValidPid(pid: number): boolean {
  return Number.isSafeInteger(pid) && pid > 0;
}

function run(file: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      execFile(
        file,
        args,
        { timeout: LOOKUP_TIMEOUT_MS, windowsHide: true, encoding: "utf8", env },
        (error, stdout) => {
          const text = typeof stdout === "string" ? stdout.trim() : "";
          resolve(error || text === "" ? undefined : text);
        },
      );
    } catch {
      resolve(undefined);
    }
  });
}

/** When the process with this pid started, as text that is equal for two reads of the same process; undefined when no such process or the lookup failed. */
export function processStartTime(pid: number): Promise<string | undefined> {
  // The pid reaches a command line below, so anything but a positive integer stops here without spawning.
  if (!isValidPid(pid)) return Promise.resolve(undefined);
  if (process.platform === "win32") {
    return run("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).StartTime.ToFileTimeUtc()`]);
  }
  // `lstart` is printed in the reader's locale and local time, so pin both: two reads of one process must give the same
  // text whatever locale or time zone Raycast or a terminal started us with, and after the Mac's time zone changes. The
  // absolute path matters because a Raycast command's PATH is not a login shell's.
  return run("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { ...process.env, LC_ALL: "C", LANG: "C", TZ: "UTC0" });
}

/** This process; startedAt "" when the lookup failed. */
export async function selfRef(): Promise<ProcessRef> {
  return { pid: process.pid, startedAt: (await processStartTime(process.pid)) ?? "" };
}

/** Whether a process with this pid exists. EPERM means it exists but belongs to someone else; only ESRCH means gone. */
function pidExists(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code !== "ESRCH";
  }
}

export async function isSameProcess(ref: ProcessRef): Promise<Identity> {
  // A pid that is not a positive integer cannot be checked, and passing 0 or a negative number to process.kill would
  // address a whole process group.
  if (!isValidPid(ref.pid)) return "unknown";
  if (!pidExists(ref.pid)) return "different";
  if (ref.startedAt === "") return "unknown";
  const startedAt = await processStartTime(ref.pid);
  if (startedAt === undefined) {
    // The lookup also fails when the process ended in between; that is a definite answer.
    return pidExists(ref.pid) ? "unknown" : "different";
  }
  return startedAt === ref.startedAt ? "same" : "different";
}

function signalTree(pid: number, signal?: NodeJS.Signals): void {
  // killProcessTree signals the process group on POSIX (falling back to the pid alone) and runs taskkill /T /F on
  // Windows when no signal is given. It does not wait for the process to exit.
  killProcessTree(
    {
      pid,
      kill: (sig?: NodeJS.Signals | number) => {
        try {
          return process.kill(pid, sig);
        } catch {
          return false;
        }
      },
    },
    signal,
  );
}

async function waitForExit(pid: number, graceMs: number): Promise<boolean> {
  const deadline = Date.now() + graceMs;
  while (pidExists(pid)) {
    const left = deadline - Date.now();
    if (left <= 0) return false;
    await new Promise((resolve) => setTimeout(resolve, Math.min(EXIT_POLL_MS, left)));
  }
  return true;
}

/**
 * Ends the process tree, but only when `isSameProcess` says "same": SIGTERM first, then, if anything of it is still
 * there after the grace period, SIGKILL. Resolves to true when a signal was sent, false when identity was not proven
 * and nothing was sent. On POSIX it resolves once nothing of the process's group is left (or, should a member not die
 * even of SIGKILL, after a second grace), so a caller never goes on while a tool's ffmpeg still writes.
 */
export async function killIdentified(ref: ProcessRef, o?: { graceMs?: number }): Promise<boolean> {
  try {
    if ((await isSameProcess(ref)) !== "same") return false;
  } catch {
    return false;
  }
  const pid = ref.pid;
  const graceMs = o?.graceMs ?? KILL_GRACE_MS;
  try {
    // Read while the process is proven alive: a group with its pid as id exists then only if the process leads it
    // (every tool and every worker is started as the leader of a group of its own; a worker's tools each lead
    // another group, so a worker's group holds the worker and nothing that writes a download).
    const group = processGroupAlive(pid);
    signalTree(pid);
    // On Windows taskkill /F is already forceful, so there is no second step.
    if (process.platform === "win32") return true;
    if (group) {
      // Waits for every member, not the leader alone: yt-dlp leaves at once on SIGTERM while its ffmpeg may not.
      if (await waitForGroupGone(pid, graceMs)) return true;
      // The group has had a member all along since its leader was proven, and a pid is never handed out again while
      // a group with that id has a member, so it is still the tool's group (see killProcessGroup).
      killProcessGroup(pid);
      await waitForGroupGone(pid, graceMs);
      return true;
    }
    if (await waitForExit(pid, graceMs)) return true;
    // A frozen or stopped process cannot act on SIGTERM. Prove identity again: the pid could have been reused while we
    // waited.
    if ((await isSameProcess(ref)) === "same") signalTree(pid, "SIGKILL");
  } catch {
    /* a signal was already sent; nothing more to report */
  }
  return true;
}

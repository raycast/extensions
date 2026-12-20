import { execFile } from "node:child_process";
import { killProcessTree } from "../run.js";
import type { ProcessRef } from "./files.js";

// This module ends up in the worker bundle, so it reaches nothing from Raycast or React. It is the only code allowed to
// signal a process by pid, and only after proving the pid still names the process that was recorded: pids are reused,
// and a stale pid in a job's state file could otherwise end a stranger's process.

const LOOKUP_TIMEOUT_MS = 5_000;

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
  // `lstart` is printed in the process's locale, so pin it: two reads of one process must give the same text whatever
  // locale Raycast or a terminal started us with. The absolute path matters because a Raycast command's PATH is not a
  // login shell's.
  return run("/bin/ps", ["-o", "lstart=", "-p", String(pid)], { ...process.env, LC_ALL: "C", LANG: "C" });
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

/** Ends the process tree only when `isSameProcess` says "same". Resolves to whether a signal was sent. */
export async function killIdentified(ref: ProcessRef): Promise<boolean> {
  if ((await isSameProcess(ref)) !== "same") return false;
  const pid = ref.pid;
  // killProcessTree signals the process group on POSIX (falling back to the pid alone) and runs taskkill /T on Windows.
  // It does not wait for the process to exit.
  killProcessTree({
    pid,
    kill: (signal?: NodeJS.Signals | number) => {
      try {
        return process.kill(pid, signal);
      } catch {
        return false;
      }
    },
  });
  return true;
}

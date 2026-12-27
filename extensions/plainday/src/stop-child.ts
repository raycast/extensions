import type { ChildProcess } from "child_process";

/**
 * Stops a child process, but only one that started and is still running.
 *
 * `child.kill()` on a child whose spawn failed (a missing binary), before Node has reported the
 * failure, signals pid 0: the caller's whole process group. Extensions run inside Raycast's
 * backend, which shares a process group with Raycast itself, so that one call quits Raycast.
 */
export function stopChild(child: ChildProcess, signal?: NodeJS.Signals): void {
  if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  child.kill(signal);
}

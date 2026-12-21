import { exec, execFile } from "child_process";
import { constants } from "fs";
import { access } from "fs/promises";
import { win32 } from "path";
import { Process } from "../types";
import { killElevatedOnWindows, killOnWindows, KillResult, KillTarget } from "./kill";
import type { MacProcessMetric } from "./mac-metrics";
import type { CommandSpec } from "./platform";
import {
  isMac,
  isWindows,
  getKillAllCommand,
  getKillCommand,
  getKillTreeCommand,
  getProcessListCommandSpec,
  getProcessRunningCheckCommand,
  getRestartLaunchPath,
  getRestartCommand,
  getPlatformSpecificErrorHelp,
  parseProcessLine,
  getProcessType,
  getAppName,
  hasRestartLaunchPath,
} from "./platform";
import { createCpuTracker, createGpuTracker, fetchWindowsSnapshot, WindowsSnapshot } from "./windows-snapshot";

const EXEC_OPTIONS = { maxBuffer: 10 * 1024 * 1024 };
const PROCESS_EXIT_POLL_INTERVAL_MS = 250;
const PROCESS_EXIT_TIMEOUT_MS = 5000;

function executeCommand(command: string): Promise<void> {
  return new Promise((resolve, reject) => {
    exec(command, EXEC_OPTIONS, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function executeCommandWithOutput(command: CommandSpec): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = command.env ? { ...EXEC_OPTIONS, env: { ...process.env, ...command.env } } : EXEC_OPTIONS;
    execFile(command.executable, command.args, options, (error, stdout) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(stdout);
    });
  });
}

function sleepForProcessExitPollInterval(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, PROCESS_EXIT_POLL_INTERVAL_MS);
  });
}

async function isProcessRunning(processId: number): Promise<boolean> {
  try {
    await executeCommand(getProcessRunningCheckCommand(processId));
    return true;
  } catch {
    return false;
  }
}

async function waitForProcessExit(processIds: number | number[]): Promise<void> {
  const timeoutAt = Date.now() + PROCESS_EXIT_TIMEOUT_MS;
  let remaining = new Set(
    (Array.isArray(processIds) ? processIds : [processIds]).filter((id) => Number.isInteger(id) && id > 0),
  );

  while (remaining.size > 0 && Date.now() < timeoutAt) {
    const stillRunning = await Promise.all(
      [...remaining].map(async (id) => ((await isProcessRunning(id)) ? id : null)),
    );
    remaining = new Set(stillRunning.filter((id): id is number => id !== null));
    if (remaining.size === 0) {
      return;
    }

    await sleepForProcessExitPollInterval();
  }

  if (remaining.size === 0) {
    return;
  }

  throw new Error("The process did not fully exit before restart.");
}

async function assertRestartLaunchPathExists(process: Process): Promise<void> {
  const launchPath = getRestartLaunchPath(process);
  if (!launchPath) {
    throw new Error("The selected process cannot be restarted because its launch path is unavailable.");
  }

  try {
    await access(launchPath, constants.F_OK);
  } catch {
    throw new Error("The selected process cannot be restarted because its launch path no longer exists.");
  }
}

/**
 * Windows reports how much CPU and GPU time a process has used in total, not how busy it is
 * right now, so usage is the difference between two refreshes. The trackers keep the last one.
 */
const windowsCpuTracker = createCpuTracker();
const windowsGpuTracker = createGpuTracker();

/**
 * The first query reads the counters twice, this far apart, so the list opens with real
 * usage instead of 0% everywhere. Longer gives steadier numbers, shorter a faster first list.
 */
const FIRST_USAGE_SAMPLE_MS = 250;

/**
 * `gpuByProcessId` is left out when Windows did not provide GPU counters; the processes then
 * carry no GPU usage at all, rather than a misleading 0%.
 */
export function toProcesses(
  snapshot: WindowsSnapshot,
  cpuByProcessId: Map<number, number>,
  gpuByProcessId?: Map<number, number>,
): Process[] {
  return snapshot.processes.map((item) => {
    const type = getProcessType(item.path);
    const process: Process = {
      id: item.id,
      pid: item.parentId,
      cpu: cpuByProcessId.get(item.id) ?? 0,
      mem: item.mem,
      type,
      path: item.path,
      processName: item.name,
      appName: type === "app" ? getAppName(item.path, item.name) : undefined,
    };
    if (item.startedAt) {
      process.startedAt = item.startedAt;
    }
    if (snapshot.notRespondingProcessIds.has(item.id)) {
      process.isNotResponding = true;
    }
    if (gpuByProcessId) {
      process.gpu = gpuByProcessId.get(item.id) ?? 0;
    }
    return process;
  });
}

export function applyMacMetrics(processes: Process[], metricsByPid: Map<number, MacProcessMetric>): Process[] {
  if (metricsByPid.size === 0) {
    return processes;
  }

  return processes.map((process) => {
    const metric = metricsByPid.get(process.id);
    if (!metric) {
      return process;
    }

    const updated: Process = {
      ...process,
      mem:
        typeof metric.memKiB === "number" && Number.isFinite(metric.memKiB) && metric.memKiB > 0
          ? metric.memKiB
          : process.mem,
    };
    if (
      typeof metric.responsiblePid === "number" &&
      Number.isInteger(metric.responsiblePid) &&
      metric.responsiblePid > 1
    ) {
      updated.responsiblePid = metric.responsiblePid;
    }
    return updated;
  });
}

/**
 * Fetch all running processes.
 */
export async function fetchRunningProcesses(): Promise<Process[]> {
  if (isWindows) {
    const snapshot = await fetchWindowsSnapshot({
      baselineMs: windowsCpuTracker.hasBaseline() ? undefined : FIRST_USAGE_SAMPLE_MS,
    });
    if (snapshot.baseline) {
      windowsCpuTracker.update(snapshot.baseline);
    }
    if (snapshot.gpuBaseline) {
      windowsGpuTracker.update(snapshot.gpuBaseline);
    }
    const gpuByProcessId = snapshot.gpu ? windowsGpuTracker.update(snapshot.gpu) : undefined;
    return toProcesses(snapshot, windowsCpuTracker.update(snapshot), gpuByProcessId);
  }

  const stdout = await executeCommandWithOutput(getProcessListCommandSpec());
  const parsed = stdout.split("\n").map(parseProcessLine).filter(Boolean) as Partial<Process>[];

  const processes = parsed
    .filter((p) => p?.processName)
    .map((p) => {
      const path = p.path || "";
      const processName = p.processName || "";
      const type = getProcessType(path);

      return {
        id: p.id || 0,
        pid: p.pid || 0,
        cpu: p.cpu || 0,
        mem: p.mem || 0,
        type,
        path,
        processName,
        appName: type === "app" ? getAppName(path, processName) : undefined,
      } as Process;
    })
    .filter((p) => p.processName !== "");

  if (isMac && processes.length > 0) {
    const { fetchMacProcessMetrics } = await import("./mac-metrics");
    const metricsByPid = await fetchMacProcessMetrics(processes.map((item) => item.id));
    return applyMacMetrics(processes, metricsByPid);
  }

  return processes;
}

export async function terminateProcess(processId: number, force = false): Promise<void> {
  await executeCommand(getKillCommand(processId, force));
}

export async function terminateProcessesByName(processName: string, force = false): Promise<void> {
  await executeCommand(getKillAllCommand(processName, force));
}

export async function terminateProcessTree(
  processIds: number | number[],
  force = false,
  descend = true,
): Promise<void> {
  await executeCommand(getKillTreeCommand(processIds, force, descend));
}

/**
 * The grouped processes that Kill and Restart end along with a row. A macOS group can hold
 * processes that are only responsible to the app, such as commands started in a terminal;
 * those are left running.
 */
/**
 * Whether ending a row also ends everything it started. A grouped app names the processes that
 * belong to it, so its descendants outside them, such as a terminal's commands, stay running.
 */
function shouldDescend(process: Process): boolean {
  return process.type !== "aggregatedApp" || process.killChildProcessIds === undefined;
}

export function getEndedChildProcessIds(process: Process): number[] {
  if (process.type !== "aggregatedApp") {
    return [];
  }
  return process.killChildProcessIds ?? process.childProcessIds ?? [];
}

/**
 * Every positive process id a macOS kill or restart action should cover: the main process,
 * the grouped processes that belong to the app, and any already-resolved target ids.
 */
export function getMacTargetProcessIds(process: Process, targets: KillTarget[]): number[] {
  const ids = new Set<number>();
  const add = (id: number) => {
    if (Number.isInteger(id) && id > 0) {
      ids.add(id);
    }
  };

  add(process.id);
  for (const childId of getEndedChildProcessIds(process)) {
    add(childId);
  }
  for (const target of targets) {
    add(target.id);
  }

  return [...ids];
}

/**
 * The processes a row stands for: the process itself, or every process of a grouped app
 * (they are siblings rather than a tree, so each one is named). `startedAtById` must come
 * from the same process list the row was drawn from, so that the targets name the processes
 * the user was looking at even if their ids have been given to others since.
 */
export function getKillTargets(process: Process, startedAtById: Map<number, string | undefined>): KillTarget[] {
  const processIds = [process.id, ...getEndedChildProcessIds(process)];
  return processIds.map((id) => ({ id, startedAt: startedAtById.get(id) ?? "" }));
}

/**
 * Kills a process, or every process of a grouped app, and reports what became of it.
 * On Windows the result is verified; on macOS the kill command failing is an exception, as
 * before.
 */
export async function killProcess(process: Process, targets: KillTarget[], force = false): Promise<KillResult> {
  if (isWindows) {
    return killOnWindows({
      targets,
      force,
      tree: process.type === "aggregatedApp",
      notRespondingIds: process.isNotResponding ? targets.map((target) => target.id) : [],
    });
  }

  if (process.type === "aggregatedApp") {
    await terminateProcessTree(getMacTargetProcessIds(process, targets), force, shouldDescend(process));
  } else {
    await terminateProcess(process.id, force);
  }
  return { outcome: "killed", survivors: [], forced: force };
}

/** Kills every process with a name. On Windows the name is matched literally and the result is verified. */
export async function killProcessesByName(processName: string, force = false): Promise<KillResult> {
  if (isWindows) {
    return killOnWindows({ name: processName, force });
  }

  await terminateProcessesByName(processName, force);
  return { outcome: "killed", survivors: [], forced: force };
}

/** Windows only: a forced kill of what an earlier attempt left, after the administrator prompt. */
export async function killTargetsAsAdministrator(targets: KillTarget[]): Promise<KillResult> {
  return killElevatedOnWindows(targets);
}

/**
 * Starts an executable on Windows. Its path and folder travel as environment variables, so
 * no character in them (quotes of any kind, brackets) can change what PowerShell runs. Only
 * the folder needs escaping: Start-Process reads it as a wildcard pattern.
 */
function launchOnWindows(launchPath: string): Promise<void> {
  const directory = win32.dirname(launchPath);
  const script = `
$ErrorActionPreference = 'Stop'
$directory = $env:KILL_PROCESS_LAUNCH_DIRECTORY -replace '([\\[\\]*?\`])', '\`$1'
if ($directory) {
  Start-Process -FilePath $env:KILL_PROCESS_LAUNCH_PATH -WorkingDirectory $directory
} else {
  Start-Process -FilePath $env:KILL_PROCESS_LAUNCH_PATH
}
`;
  const environment = {
    ...globalThis.process.env,
    KILL_PROCESS_LAUNCH_PATH: launchPath,
    KILL_PROCESS_LAUNCH_DIRECTORY: directory === "." || directory === launchPath ? "" : directory,
  };

  return new Promise((resolve, reject) => {
    execFile(
      "powershell",
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(script, "utf16le").toString("base64"),
      ],
      { windowsHide: true, env: environment },
      (error) => (error ? reject(new Error("The process was ended, but it could not be started again.")) : resolve()),
    );
  });
}

export async function relaunchProcess(process: Process): Promise<void> {
  if (!hasRestartLaunchPath(process)) {
    throw new Error("The selected process cannot be restarted because its launch path is unavailable.");
  }

  await assertRestartLaunchPathExists(process);

  if (isWindows) {
    await launchOnWindows(getRestartLaunchPath(process)!);
    return;
  }

  const restartCommand = getRestartCommand(process);
  if (!restartCommand) {
    throw new Error("The selected process does not have a supported restart command on this platform.");
  }

  await executeCommand(restartCommand);
}

export async function restartProcess(process: Process, targets: KillTarget[], force = false): Promise<void> {
  if (!hasRestartLaunchPath(process)) {
    throw new Error("The selected process cannot be restarted because its launch path is unavailable.");
  }
  // Checked before anything is ended: a process that cannot be started again is left alone.
  await assertRestartLaunchPathExists(process);

  if (isWindows) {
    const { outcome } = await killOnWindows({
      targets,
      force,
      tree: true,
      notRespondingIds: process.isNotResponding ? targets.map((target) => target.id) : [],
    });
    if (outcome === "still-running") {
      throw new Error("It was asked to close and is still running. Use Force Restart to end it.");
    }
    if (outcome === "access-denied") {
      throw new Error("Windows did not allow it to be ended. Administrator rights are needed.");
    }
    // The kill is verified, and "not-found" means it had already exited: start it either way.
    await relaunchProcess(process);
    return;
  }

  const targetIds = getMacTargetProcessIds(process, targets);
  try {
    await terminateProcessTree(targetIds, force, shouldDescend(process));
  } catch (error) {
    const help = getPlatformSpecificErrorHelp("restart", force);
    const details = error instanceof Error ? error.message : "Unknown error";
    const message = help.message ? `${help.message}: ${details}` : details;
    throw new Error(message);
  }

  await waitForProcessExit(targetIds);
  await relaunchProcess(process);
}

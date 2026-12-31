/**
 * Turns the recorded processes into the app list the views show: checks each one
 * against the live process table, groups an app's helpers under it the way
 * Mac Performance Monitor does, and sorts the result
 */

import { listRunningProcesses } from "swift:../../swift";
import { ActiveProcess, getActiveProcesses } from "./queries";
import { AppGroup, SortMetric, SubprocessItem } from "./types";

/** Rounds to one decimal place */
function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

// ---------------------------------------------------------------------------
// Running processes (from the Swift helper in swift/)
// ---------------------------------------------------------------------------

/** One running process, as listed by the Swift helper */
interface RunningProcess {
  pid: number;
  path: string | null;
  /** macOS accounts an app and every helper working for it to one resource coalition */
  coalitionId: number | null;
  /** The process macOS holds responsible for this one: the app, for its helpers */
  responsiblePid: number | null;
  /** "Safari" when this is the main executable of Safari.app, otherwise null */
  appName: string | null;
  /** When the process started, in seconds since 1970 */
  startTime: number | null;
}

/** The main binary of the native app. Its presence means the recorder is running */
const MONITOR_BINARY = "/Mac Performance Monitor.app/Contents/MacOS/Mac Performance Monitor";

/** The app a coalition of several processes belongs to */
interface CoalitionApp {
  name: string;
  /** The process the app is named after (the app itself, usually) */
  leaderPid: number;
}

/** A snapshot of the processes running on this Mac right now */
export interface ProcessTable {
  /** Every running process, by PID */
  running: Map<number, RunningProcess>;
  /** The app behind each coalition that has more than one process, by coalition id */
  appByCoalition: Map<number, CoalitionApp>;
  /** Whether the Mac Performance Monitor app itself is running */
  isMonitorRunning: boolean;
}

/** The name a process shows on its own: its app's name, else its executable's file name */
function runningProcessName(proc: RunningProcess): string {
  if (proc.appName !== null) {
    return proc.appName;
  }
  if (proc.path !== null) {
    return proc.path.substring(proc.path.lastIndexOf("/") + 1);
  }
  return "PID " + proc.pid;
}

/**
 * Names a coalition the way Mac Performance Monitor does (AppGrouping.leader in its
 * source): after the member most other members name as responsible for them;
 * otherwise after an app's main executable; otherwise after the oldest member.
 * A lower PID stands in for "older"
 */
function coalitionApp(members: RunningProcess[]): CoalitionApp {
  const byPid = members.slice();
  byPid.sort((a, b) => a.pid - b.pid);

  // Count how many members name each PID as responsible for them
  const votes = new Map<number, number>();
  for (const member of byPid) {
    if (member.responsiblePid !== null) {
      const current = votes.get(member.responsiblePid);
      if (current === undefined) {
        votes.set(member.responsiblePid, 1);
      } else {
        votes.set(member.responsiblePid, current + 1);
      }
    }
  }

  let leader: RunningProcess | null = null;
  let topVotes = 0;
  for (const member of byPid) {
    const memberVotes = votes.get(member.pid);
    if (memberVotes !== undefined && memberVotes > topVotes) {
      leader = member;
      topVotes = memberVotes;
    }
  }
  if (leader === null) {
    for (const member of byPid) {
      if (member.appName !== null) {
        leader = member;
        break;
      }
    }
  }
  if (leader === null) {
    leader = byPid[0];
  }

  return { name: runningProcessName(leader), leaderPid: leader.pid };
}

/** Lists every running process and works out which app each coalition belongs to */
export async function getProcessTable(): Promise<ProcessTable> {
  const processes = (await listRunningProcesses()) as RunningProcess[];

  const running = new Map<number, RunningProcess>();
  const membersByCoalition = new Map<number, RunningProcess[]>();
  let isMonitorRunning = false;
  for (const proc of processes) {
    running.set(proc.pid, proc);
    if (proc.path !== null && proc.path.endsWith(MONITOR_BINARY)) {
      isMonitorRunning = true;
    }
    if (proc.coalitionId !== null) {
      const members = membersByCoalition.get(proc.coalitionId);
      if (members === undefined) {
        membersByCoalition.set(proc.coalitionId, [proc]);
      } else {
        members.push(proc);
      }
    }
  }

  // A coalition with a single process is just that process, not an app group
  const appByCoalition = new Map<number, CoalitionApp>();
  for (const [coalitionId, members] of membersByCoalition) {
    if (members.length > 1) {
      appByCoalition.set(coalitionId, coalitionApp(members));
    }
  }

  return { running: running, appByCoalition: appByCoalition, isMonitorRunning: isMonitorRunning };
}

// ---------------------------------------------------------------------------
// Grouping processes into applications
// ---------------------------------------------------------------------------

/**
 * The kernel truncates process names to 16 characters. When the name looks
 * truncated and we know the binary's path, use the file name from the path instead
 */
function resolveProcessName(name: string, executablePath: string | null): string {
  if (executablePath !== null && name.length >= 15) {
    const lastSlash = executablePath.lastIndexOf("/");
    const fileName = executablePath.substring(lastSlash + 1);
    if (fileName.length > 0) {
      return fileName;
    }
  }
  if (name.length === 0) {
    return "Unknown";
  }
  return name;
}

/** A recorded process together with the app it was attributed to */
interface AttributedProcess {
  proc: ActiveProcess;
  appName: string;
  /** True when this process is the one its app is named after */
  isLeader: boolean;
}

/**
 * Drops recorded processes that are no longer running (no live process with the same
 * PID and start time) and attaches an app name to the rest: the app of its coalition
 * when the coalition has several processes, otherwise the process's own name
 */
function attributeProcesses(processes: ActiveProcess[], table: ProcessTable): AttributedProcess[] {
  const result: AttributedProcess[] = [];
  for (const proc of processes) {
    const running = table.running.get(proc.pid);
    if (running === undefined) {
      continue; // it has quit since it was recorded
    }
    // macOS gives a quit process's PID to a new process sooner or later. A different
    // start time means this PID now belongs to another process, so the recorded one
    // has quit, and the quit and kill actions must not reach the new one
    if (proc.startTime !== null && running.startTime !== null) {
      if (Math.abs(proc.startTime - running.startTime) > 0.001) {
        continue;
      }
    }

    let appName = resolveProcessName(proc.name, proc.executablePath);
    let isLeader = true;
    if (running.coalitionId !== null) {
      const app = table.appByCoalition.get(running.coalitionId);
      if (app !== undefined) {
        appName = app.name;
        isLeader = app.leaderPid === proc.pid;
      }
    }
    result.push({ proc: proc, appName: appName, isLeader: isLeader });
  }
  return result;
}

/**
 * Adds up every live process into its application. Pure: no I/O.
 *
 * Each group's "primary" process is the one the app is named after when it was
 * recorded, otherwise the lowest-PID member. Its path and bundle id are what the
 * views show and what Quit App uses
 */
export function groupProcesses(processes: ActiveProcess[], table: ProcessTable): AppGroup[] {
  const groups = new Map<string, AppGroup>();
  // Tracks, per group, whether the current primary is the app's leader process
  const primaryIsLeader = new Map<string, boolean>();

  for (const entry of attributeProcesses(processes, table)) {
    const proc = entry.proc;
    const appName = entry.appName;

    let group = groups.get(appName);
    if (group === undefined) {
      group = {
        appName: appName,
        processCount: 0,
        pids: [],
        memoryBytes: 0,
        cpuPercent: 0,
        gpuPercent: 0,
        diskReadBytes: 0,
        diskWrittenBytes: 0,
        energyImpact: 0,
        primaryPid: proc.pid,
        executablePath: proc.executablePath,
        bundleId: proc.bundleId,
      };
      groups.set(appName, group);
      primaryIsLeader.set(appName, false);
    }

    group.processCount += 1;
    group.pids.push(proc.pid);
    group.memoryBytes += proc.memoryBytes;
    group.cpuPercent += proc.cpuPercent;
    group.gpuPercent += proc.gpuPercent;
    group.diskReadBytes += proc.diskReadRate;
    group.diskWrittenBytes += proc.diskWriteRate;
    group.energyImpact += proc.energyImpact;

    // Should this process become the group's primary?
    const currentIsLeader = primaryIsLeader.get(appName) === true;
    let takeOver = false;
    if (entry.isLeader && !currentIsLeader) {
      takeOver = true; // the app's leader always beats a helper
    } else if (entry.isLeader === currentIsLeader && proc.pid < group.primaryPid) {
      takeOver = true; // same kind: the older (lower PID) one wins
    }
    if (takeOver) {
      group.primaryPid = proc.pid;
      group.executablePath = proc.executablePath;
      group.bundleId = proc.bundleId;
      primaryIsLeader.set(appName, entry.isLeader);
    }
  }

  const result: AppGroup[] = [];
  for (const group of groups.values()) {
    group.cpuPercent = round1(group.cpuPercent);
    group.gpuPercent = round1(group.gpuPercent);
    group.energyImpact = round1(group.energyImpact);
    result.push(group);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Sorting
// ---------------------------------------------------------------------------

/** The value of one metric for an app, used for sorting and leaderboards */
export function metricValue(app: AppGroup, metric: SortMetric): number {
  switch (metric) {
    case "memory":
      return app.memoryBytes;
    case "cpu":
      return app.cpuPercent;
    case "gpu":
      return app.gpuPercent;
    case "disk":
      return app.diskReadBytes + app.diskWrittenBytes;
    case "energy":
      return app.energyImpact;
  }
}

/** Returns a new array sorted by the metric, highest first. Ties are broken by name */
export function sortApps(apps: AppGroup[], metric: SortMetric): AppGroup[] {
  const sorted = apps.slice();
  sorted.sort((a, b) => {
    const difference = metricValue(b, metric) - metricValue(a, metric);
    if (difference !== 0) {
      return difference;
    }
    return a.appName.localeCompare(b.appName);
  });
  return sorted;
}

/** The busiest `count` apps by a metric, skipping apps that use none of it right now */
export function topApps(apps: AppGroup[], metric: SortMetric, count: number): AppGroup[] {
  const sorted = sortApps(apps, metric);
  const result: AppGroup[] = [];
  for (const app of sorted) {
    if (result.length === count || metricValue(app, metric) <= 0) {
      break;
    }
    result.push(app);
  }
  return result;
}

// ---------------------------------------------------------------------------
// One app's processes (Inspect Processes)
// ---------------------------------------------------------------------------

/**
 * Lists the live processes that belong to one application, largest memory first
 */
export async function getAppSubprocesses(appName: string): Promise<SubprocessItem[]> {
  const processes = await getActiveProcesses();
  const table = await getProcessTable();

  const items: SubprocessItem[] = [];
  for (const entry of attributeProcesses(processes, table)) {
    if (entry.appName !== appName) {
      continue;
    }
    const proc = entry.proc;
    items.push({
      pid: proc.pid,
      name: resolveProcessName(proc.name, proc.executablePath),
      executablePath: proc.executablePath === null ? "" : proc.executablePath,
      memoryBytes: proc.memoryBytes,
      cpuPercent: round1(proc.cpuPercent),
      gpuPercent: round1(proc.gpuPercent),
      diskReadBytes: proc.diskReadRate,
      diskWrittenBytes: proc.diskWriteRate,
      energyImpact: round1(proc.energyImpact),
      architecture: proc.architecture,
      isTranslated: proc.isTranslated,
    });
  }

  items.sort((a, b) => b.memoryBytes - a.memoryBytes);
  return items;
}

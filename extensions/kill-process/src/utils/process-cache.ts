import { Process } from "../types";

/**
 * The last process list, kept so the command can show something the moment it opens.
 *
 * Reading the process table on Windows takes about a second, and several on a machine that
 * is struggling, which is exactly when this command gets opened. The stored list is only a
 * placeholder until the first real one arrives: process ids get reused, so nothing in it may
 * be acted on.
 */

/** Raised whenever the stored shape changes; entries written by another version are ignored. */
const VERSION = 1;

const PROCESS_TYPES: Process["type"][] = ["prefPane", "app", "binary", "aggregatedApp"];

export function serializeProcesses(processes: Process[]): string {
  return JSON.stringify({
    version: VERSION,
    processes: processes.map((item) => ({
      id: item.id,
      pid: item.pid,
      cpu: item.cpu,
      mem: item.mem,
      type: item.type,
      path: item.path,
      processName: item.processName,
      appName: item.appName,
      responsiblePid: item.responsiblePid,
      gpu: item.gpu,
      // `isNotResponding` is left out on purpose: a frozen app from last time is not news.
    })),
  });
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function parseCachedProcesses(text: string | undefined): Process[] {
  if (!text) {
    return [];
  }

  try {
    const stored = JSON.parse(text) as { version?: unknown; processes?: unknown };
    if (stored?.version !== VERSION || !Array.isArray(stored.processes)) {
      return [];
    }

    return stored.processes.flatMap((item: Partial<Process> | null): Process[] => {
      if (
        !item ||
        !isNumber(item.id) ||
        !isNumber(item.pid) ||
        !isNumber(item.cpu) ||
        !isNumber(item.mem) ||
        typeof item.processName !== "string" ||
        item.processName === "" ||
        typeof item.path !== "string" ||
        !PROCESS_TYPES.includes(item.type as Process["type"])
      ) {
        return [];
      }

      const process: Process = {
        id: item.id,
        pid: item.pid,
        cpu: item.cpu,
        mem: item.mem,
        type: item.type as Process["type"],
        path: item.path,
        processName: item.processName,
        appName: typeof item.appName === "string" ? item.appName : undefined,
      };
      if (isNumber(item.responsiblePid) && item.responsiblePid > 1) {
        process.responsiblePid = item.responsiblePid;
      }
      if (isNumber(item.gpu)) {
        process.gpu = item.gpu;
      }
      return [process];
    });
  } catch {
    return [];
  }
}

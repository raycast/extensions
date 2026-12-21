import { Process } from "../types";
import { isWindows } from "./platform";

const RESPONSIBLE_GROUP_PREFIX = "responsible:";

function getOuterAppBundlePath(path: string): string | undefined {
  return path.match(/^(.+?\.app)(?:\/|$)/)?.[1];
}

function resolveResponsibleOwner(process: Process, processesById: Map<number, Process>): Process {
  const visited = new Set<number>([process.id]);
  let current = process;

  for (;;) {
    const respPid = current.responsiblePid;
    if (respPid === undefined || respPid <= 1 || visited.has(respPid)) {
      return current;
    }

    const owner = processesById.get(respPid);
    if (!owner) {
      return current;
    }

    visited.add(respPid);
    current = owner;
  }
}

/**
 * Windows has no app bundle to group by, and the executable alone is not enough:
 * unrelated node.exe or cmd.exe instances would merge into one entry. A group is
 * a process plus the descendants running the same executable, so the key is the
 * topmost ancestor still running it.
 */
export function createWindowsGroupKeyResolver(processes: Process[]): (process: Process) => string | undefined {
  const processesById = new Map(processes.map((process) => [process.id, process]));

  return (process) => {
    if (!process.path) {
      return undefined;
    }

    const executable = process.path.toLowerCase();
    const visited = new Set([process.id]);
    let root = process;

    for (;;) {
      const parent = processesById.get(root.pid);
      if (!parent || visited.has(parent.id) || parent.path.toLowerCase() !== executable) {
        return `${executable}#${root.id}`;
      }

      visited.add(parent.id);
      root = parent;
    }
  };
}

function createMacGroupKeyResolver(processes: Process[]): (process: Process) => string | undefined {
  const processesById = new Map(processes.map((process) => [process.id, process]));

  return (process) => {
    const bundlePath = getOuterAppBundlePath(process.path);
    if (bundlePath) {
      return bundlePath;
    }

    if (process.type === "prefPane") {
      return undefined;
    }

    const owner = resolveResponsibleOwner(process, processesById);
    const ownerBundlePath = getOuterAppBundlePath(owner.path);
    if (ownerBundlePath) {
      return ownerBundlePath;
    }

    if (owner.responsiblePid !== undefined && owner.responsiblePid > 1) {
      return `${RESPONSIBLE_GROUP_PREFIX}${owner.id}`;
    }

    return undefined;
  };
}

function createGroupKeyResolver(processes: Process[]): (process: Process) => string | undefined {
  if (isWindows) {
    return createWindowsGroupKeyResolver(processes);
  }
  return createMacGroupKeyResolver(processes);
}

function getAppNameFromGroupKey(groupKey: string, processes: Process[]): string {
  if (isWindows) {
    return processes[0].processName;
  }
  if (groupKey.startsWith(RESPONSIBLE_GROUP_PREFIX)) {
    const ownerId = Number(groupKey.slice(RESPONSIBLE_GROUP_PREFIX.length));
    return processes.find((process) => process.id === ownerId)?.processName ?? processes[0].processName;
  }
  return groupKey.match(/([^/]+)\.app$/)?.[1] ?? groupKey;
}

function findMainProcess(processes: Process[], appName: string, groupKey: string): Process {
  const processIds = new Set(processes.map((process) => process.id));
  const rootProcess = processes.find((process) => !processIds.has(process.pid));
  if (isWindows) {
    return rootProcess ?? processes[0];
  }
  if (groupKey.startsWith(RESPONSIBLE_GROUP_PREFIX)) {
    const ownerId = Number(groupKey.slice(RESPONSIBLE_GROUP_PREFIX.length));
    return processes.find((process) => process.id === ownerId) ?? rootProcess ?? processes[0];
  }
  return (
    processes.find((process) => process.processName === appName) ??
    processes.find((process) => process.type === "app" && !processIds.has(process.pid)) ??
    processes.find((process) => process.type === "app") ??
    rootProcess ??
    processes[0]
  );
}

/**
 * Whether a grouped process belongs to the app itself: it runs from the app's own bundle, or
 * it is an XPC service. Anything else in the group is only responsible to the app, such as a
 * background ssh session started in a terminal.
 */
function isOwnAppProcess(process: Process, groupKey: string): boolean {
  return getOuterAppBundlePath(process.path) === groupKey || /\.xpc(?:\/|$)/.test(process.path);
}

function aggregateAppProcesses(groupKey: string, processes: Process[]): Process {
  const appName = getAppNameFromGroupKey(groupKey, processes);
  const mainProcess = findMainProcess(processes, appName, groupKey);
  const childProcesses = processes.filter((process) => process.id !== mainProcess.id);

  return {
    ...mainProcess,
    cpu: processes.reduce((total, process) => total + process.cpu, 0),
    mem: processes.reduce((total, process) => total + process.mem, 0),
    type: "aggregatedApp",
    path: mainProcess.path || groupKey,
    processName: mainProcess.processName || appName,
    appName,
    childProcessCount: childProcesses.length,
    childProcessIds: childProcesses.map((process) => process.id),
    // Only an app's group is narrowed to its own processes. A group led by a standalone program keeps
    // every grouped process, workers included, as before.
    killChildProcessIds:
      !isWindows && getOuterAppBundlePath(groupKey)
        ? childProcesses.filter((process) => isOwnAppProcess(process, groupKey)).map((process) => process.id)
        : undefined,
    childProcesses: isWindows ? undefined : childProcesses,
    // An app is frozen when any of its windows is, whichever of its processes owns it.
    isNotResponding: processes.some((process) => process.isNotResponding) || undefined,
    gpu: processes.some((process) => process.gpu !== undefined)
      ? Math.min(
          100,
          processes.reduce((total, process) => total + (process.gpu ?? 0), 0),
        )
      : undefined,
  };
}

export function groupRelatedProcesses(processes: Process[]): Process[] {
  const appGroups = new Map<string, Process[]>();
  const ungroupedProcesses: Process[] = [];
  const getGroupKey = createGroupKeyResolver(processes);

  for (const process of processes) {
    const groupKey = getGroupKey(process);
    if (!groupKey) {
      ungroupedProcesses.push(process);
      continue;
    }

    const group = appGroups.get(groupKey);
    if (group) {
      group.push(process);
    } else {
      appGroups.set(groupKey, [process]);
    }
  }

  appGroups.forEach((group, groupKey) => {
    ungroupedProcesses.push(group.length > 1 ? aggregateAppProcesses(groupKey, group) : group[0]);
  });

  return ungroupedProcesses;
}

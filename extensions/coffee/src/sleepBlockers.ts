import { runAppleScript } from "@raycast/utils";
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import {
  getMacCaffeinationState,
  getProcessArgs,
  getProcessIdentity,
  managedPid,
  ProcessIdentity,
  runPs,
  sameProcess,
} from "./caffeination";

type Blocks = "system" | "display";

export interface Assertion {
  pid: number;
  /** As pmset reports it, which can be cut short. */
  processName: string;
  blocks: Blocks;
  reason: string;
  heldSeconds: number;
  /** Null when the process holds it until it lets go. */
  timeoutSeconds: number | null;
  /** The process this one holds the assertion for, such as the app whose audio coreaudiod plays. */
  createdForPid?: number;
}

export interface ProcessInfo {
  pid: number;
  /** The app's name for anything inside an app bundle, otherwise the executable's. */
  name: string;
  path?: string;
  appPath?: string;
}

/**
 * macOS lets only its holder release an assertion, so ending someone else's means ending a process.
 * For caffeinate that's the same thing: whatever started it keeps running.
 */
export interface StopTarget {
  kind: "caffeinate" | "app" | "process";
  /** For "app", the app's main process, which can differ from the helper that keeps the Mac awake. */
  process: ProcessIdentity;
}

export interface SleepBlocker {
  id: string;
  /** "system" is macOS's and Raycast's own activity, which is normal while the Mac is in use. */
  category: "blocker" | "system";
  isCoffee: boolean;
  /** The process that holds the assertions. */
  holder: ProcessInfo;
  /** Who the Mac is awake for: the holder, the process it acts for, or whatever started caffeinate. */
  owner: ProcessInfo;
  assertions: Assertion[];
  /** For caffeinate only. */
  caffeinate?: {
    command?: string;
    /** The parent first. Empty when the parent has exited and launchd took over. */
    launchedBy: ProcessInfo[];
    /** The process named by -w. */
    waitsFor?: ProcessInfo;
  };
  /** Missing for Coffee's session, which Decaffeinate stops, and for what Coffee can't or shouldn't stop. */
  stop?: StopTarget;
}

interface ProcessRow extends ProcessIdentity {
  ppid: number;
}

const COMMAND_TIMEOUT_MS = 5000;
const STOP_POLL_ATTEMPTS = 40;
const STOP_POLL_INTERVAL_MS = 50;

// Other types, such as PreventDiskIdle or BackgroundTask, don't stop idle sleep.
const BLOCKING_TYPES = new Map<string, Blocks>([
  ["PreventUserIdleSystemSleep", "system"],
  ["PreventSystemSleep", "system"],
  ["NoIdleSleepAssertion", "system"],
  ["InternalPreventSleep", "system"],
  ["PreventUserIdleDisplaySleep", "display"],
  ["NoDisplaySleepAssertion", "display"],
  ["InternalPreventDisplaySleep", "display"],
  ["UserIsActive", "display"],
]);

const SYSTEM_PROCESSES = new Set(["powerd", "WindowServer"]);

// These only pass a command on, so they don't say who wanted caffeinate.
const WRAPPERS = new Set(
  "sh bash zsh fish dash ksh csh tcsh login sudo doas su env nohup nice time timeout xargs script caffeinate".split(
    " ",
  ),
);

const ASSERTION_LINE = /^\s*pid (\d+)\((.*?)\): \[0x[\da-f]+\] (\d+):(\d+):(\d+) (\w+) named: "(.*?)"?\s*$/i;
// Only caffeinate's own options count, not those of a command it runs.
const WAIT_OPTION = /^\S*caffeinate(?:\s+-(?:[dimsu]+|[dimsu]*t\s*\d+))*\s+-[dimsu]*w\s*(\d+)(?:\s|$)/;

// launchd restarts macOS's own services right away, and some of them take the session down with them.
// The apps that come with macOS are fine to quit.
const SYSTEM_SERVICE = /^\/(?:System\/(?!(?:Cryptexes\/App\/System\/)?Applications\/)|usr\/(?:libexec|sbin)\/|sbin\/)/;

// Like choosing Quit in the app's menu: it can still ask about unsaved changes.
// Two copies of an app share a path, so only the PID tells them apart.
const QUIT_APP = `function run([pid]) {
  ObjC.import("AppKit");
  const app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(Number(pid));
  if (app.isNil()) return "missing";
  return app.terminate ? "requested" : "refused";
}`;

/** Reads the assertions that stop the Mac or its display from sleeping out of `pmset -g assertions`. */
export function parseAssertions(output: string): Assertion[] {
  const lines = output.split("\n");
  const header = lines.findIndex((line) => line.startsWith("Assertion status system-wide"));
  // An empty list would claim that nothing keeps the Mac awake.
  if (header < 0) throw new Error("Cannot read macOS power assertions");
  const assertions: Assertion[] = [];
  let current: Assertion | undefined;
  let listed = 0;
  let parsed = 0;
  for (const line of lines.slice(header + 1)) {
    if (/^(?:Kernel|Inactive) assertions/i.test(line)) break;
    if (/^\s*pid \d+\(/.test(line)) {
      listed++;
      current = undefined;
      const match = ASSERTION_LINE.exec(line);
      if (!match) continue;
      parsed++;
      const [, pid, processName, hours, minutes, seconds, type, reason] = match;
      const blocks = BLOCKING_TYPES.get(type);
      if (!blocks) continue;
      current = {
        pid: Number(pid),
        processName,
        blocks,
        reason,
        heldSeconds: Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds),
        timeoutSeconds: null,
      };
      assertions.push(current);
    } else if (current) {
      const createdFor = /^\s*Created for PID: (\d+)/.exec(line);
      if (createdFor) current.createdForPid = Number(createdFor[1]);
      const timeout = /^\s*Timeout will fire in (-?\d+) secs/.exec(line);
      if (timeout) current.timeoutSeconds = Math.max(0, Number(timeout[1]));
    }
  }
  if (listed > 0 && parsed === 0) throw new Error("Cannot read macOS power assertions");
  return assertions;
}

function runPmset(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/pmset",
      ["-g", "assertions"],
      {
        encoding: "utf8",
        env: { ...process.env, LC_ALL: "C" },
        timeout: COMMAND_TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024,
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

async function readProcessTable(): Promise<Map<number, ProcessRow>> {
  const output = await runPs(
    ["-axww", "-o", "pid=,ppid=,uid=,lstart=,comm="],
    { ...process.env, LC_ALL: "C", TZ: "UTC" },
    false,
  );
  const table = new Map<number, ProcessRow>();
  for (const line of output.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(-?\d+)\s+(\w+\s+\w+\s+\d+\s+\d+:\d+:\d+\s+\d+)\s+(.+?)\s*$/.exec(line);
    if (!match) continue;
    const pid = Number(match[1]);
    table.set(pid, {
      pid,
      ppid: Number(match[2]),
      uid: Number(match[3]),
      createdAt: match[4].replace(/\s+/g, " "),
      executable: match[5],
    });
  }
  return table;
}

function describeProcess(pid: number, table: Map<number, ProcessRow>, fallbackName = `PID ${pid}`): ProcessInfo {
  const executable = table.get(pid)?.executable;
  if (!executable) return { pid, name: fallbackName };
  // The outermost bundle names the app: "Google Chrome Helper.app" sits inside "Google Chrome.app".
  const appPath = /^(\/.*?\.app)\//.exec(executable)?.[1];
  // A login shell's name starts with "-".
  const name = (appPath ?? executable).split("/").at(-1)?.replace(/^-/, "") || fallbackName;
  return {
    pid,
    name: appPath ? name.replace(/\.app$/, "") : name,
    ...(executable.startsWith("/") && { path: executable }),
    ...(appPath && { appPath }),
  };
}

/** The processes above `pid`, closest first, without launchd. */
function getAncestors(pid: number, table: Map<number, ProcessRow>): ProcessInfo[] {
  const ancestors: ProcessInfo[] = [];
  const seen = new Set([pid]);
  let parent = table.get(pid)?.ppid;
  while (parent !== undefined && parent > 1 && !seen.has(parent) && table.has(parent)) {
    seen.add(parent);
    ancestors.push(describeProcess(parent, table));
    parent = table.get(parent)?.ppid;
  }
  return ancestors;
}

async function describeCaffeinate(
  pid: number,
  table: Map<number, ProcessRow>,
): Promise<NonNullable<SleepBlocker["caffeinate"]>> {
  // The process can exit during the scan; the rest of the row still holds.
  const command = await getProcessArgs(pid).catch(() => undefined);
  const target = WAIT_OPTION.exec(command ?? "")?.[1];
  return {
    command,
    launchedBy: getAncestors(pid, table),
    waitsFor: target === undefined ? undefined : describeProcess(Number(target), table),
  };
}

function isSystemActivity(assertions: Assertion[]): boolean {
  return assertions.every(
    ({ processName, reason, createdForPid }) =>
      createdForPid === undefined &&
      // Raycast keeps the display awake under its own name only while its window is open.
      (SYSTEM_PROCESSES.has(processName) || (processName === "Raycast" && reason === "Raycast")),
  );
}

/** The topmost process of the app that this one belongs to: Chrome itself for one of its helpers. */
function getMainPid({ pid, appPath }: ProcessInfo, table: Map<number, ProcessRow>): number {
  let mainPid = pid;
  for (const ancestor of getAncestors(pid, table)) {
    if (ancestor.appPath !== appPath) break;
    mainPid = ancestor.pid;
  }
  return mainPid;
}

function getStopTarget(
  { holder, owner, caffeinate, category, isCoffee }: SleepBlocker,
  table: Map<number, ProcessRow>,
): StopTarget | undefined {
  if (isCoffee || category === "system") return undefined;
  const target = caffeinate ? holder : owner;
  const isInApp = !caffeinate && target.appPath !== undefined;
  const row = table.get(isInApp ? getMainPid(target, table) : target.pid);
  // Another user's process, including root's, can't be signalled.
  if (!row || row.uid !== process.getuid?.()) return undefined;
  const { pid, uid, createdAt, executable } = row;
  const identity = { pid, uid, createdAt, executable };
  if (caffeinate) return { kind: "caffeinate", process: identity };
  if (SYSTEM_SERVICE.test(executable)) return undefined;
  // Stopping Raycast would stop this command too.
  const own = [describeProcess(process.pid, table), ...getAncestors(process.pid, table)];
  if (own.some(({ pid, appPath }) => pid === target.pid || (appPath && appPath === target.appPath))) return undefined;
  // launchd starts an app's XPC services, so nothing leads from them to the app, and they can't be asked to quit.
  const isApp = isInApp && !executable.includes(".xpc/");
  return { kind: isApp ? "app" : "process", process: identity };
}

async function endProcess(target: ProcessIdentity): Promise<void> {
  // The list can be old by the time the user confirms, and macOS reuses PIDs.
  if (!sameProcess(target, await getProcessIdentity(target.pid))) return;
  try {
    process.kill(target.pid, "SIGTERM");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
  for (let attempt = 0; attempt < STOP_POLL_ATTEMPTS; attempt++) {
    if (!sameProcess(target, await getProcessIdentity(target.pid))) return;
    await delay(STOP_POLL_INTERVAL_MS);
  }
  throw new Error("The process is still running. You can force it to quit in Activity Monitor.");
}

/**
 * Ends a process that keeps the Mac awake. Resolves to "requested" when an app was asked to quit,
 * which it may do later or not at all, and to "stopped" once the process is gone.
 */
export async function stopSleepBlocker(target: StopTarget): Promise<"requested" | "stopped"> {
  if (target.kind === "app") {
    // The app can quit or restart while the user decides, and macOS reuses PIDs.
    if (!sameProcess(target.process, await getProcessIdentity(target.process.pid))) return "stopped";
    const result = await runAppleScript(QUIT_APP, [String(target.process.pid)], {
      language: "JavaScript",
      timeout: COMMAND_TIMEOUT_MS,
    });
    if (result === "requested") return "requested";
    if (result !== "missing") throw new Error("The app can't quit right now.");
    // Background helpers in a bundle aren't apps to macOS.
  }
  await endProcess(target.process);
  return "stopped";
}

/** Every process that keeps the Mac or its display awake. macOS only. */
export async function getSleepBlockers(): Promise<SleepBlocker[]> {
  const coffeePid = managedPid(await getMacCaffeinationState());
  const [output, table] = await Promise.all([runPmset(), readProcessTable()]);
  // A daemon such as coreaudiod can hold assertions for several apps at once.
  const groups = new Map<string, Assertion[]>();
  for (const assertion of parseAssertions(output)) {
    const id = `${assertion.pid}-${assertion.createdForPid ?? assertion.pid}`;
    groups.set(id, [...(groups.get(id) ?? []), assertion]);
  }
  const blockers = await Promise.all(
    [...groups].map(async ([id, assertions]): Promise<SleepBlocker> => {
      const { pid, processName, createdForPid } = assertions[0];
      const holder = describeProcess(pid, table, processName);
      const isCoffee = pid === coffeePid;
      const caffeinate = holder.name === "caffeinate" ? await describeCaffeinate(pid, table) : undefined;
      const launchedBy = caffeinate?.launchedBy ?? [];
      const launcher = launchedBy.find(({ name }) => !WRAPPERS.has(name)) ?? launchedBy[0];
      const owner = isCoffee
        ? { ...holder, name: "Coffee" }
        : createdForPid !== undefined
          ? describeProcess(createdForPid, table)
          : (launcher ?? holder);
      const category = isSystemActivity(assertions) ? "system" : "blocker";
      const blocker: SleepBlocker = { id, category, isCoffee, holder, owner, assertions, caffeinate };
      return { ...blocker, stop: getStopTarget(blocker, table) };
    }),
  );
  // pmset's order changes between scans; the list must not jump while someone reads it.
  return blockers.sort(
    (a, b) =>
      Number(b.isCoffee) - Number(a.isCoffee) ||
      a.owner.name.localeCompare(b.owner.name) ||
      a.holder.pid - b.holder.pid ||
      a.owner.pid - b.owner.pid,
  );
}

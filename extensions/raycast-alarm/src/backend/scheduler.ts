import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import {
  accessSync,
  constants,
  statSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import {
  atomicWrite,
  getDataDir,
  readRunnerLock,
  readStore,
  withLock,
  writeStopSignal,
} from "../core/store";
import { findNextScheduledAlarm } from "../core/state-machine";
import { resolveSoundPath } from "../core/sounds";
import { type RunnerLock } from "../core/types";
import { buildRunnerScript } from "./runner-source";
const label = "com.raycast-alarm.scheduler";
const domain = "gui/" + process.getuid!();
const service = domain + "/" + label;
const runnerPath = () => join(getDataDir(), "bin", "alarm-runner.mjs");
const agentsDir = () =>
  process.env.RAYCAST_ALARM_AGENTS_DIR ||
  join(homedir(), "Library", "LaunchAgents");
const execute = (file: string, args: string[]) =>
  execFileSync(file, args, {
    encoding: "utf8",
    timeout: 4000,
    stdio: ["ignore", "pipe", "pipe"],
  });
type Execute = typeof execute;
function executable(p: string) {
  try {
    accessSync(p, constants.X_OK);
    return statSync(p).isFile();
  } catch {
    return false;
  }
}
export function nodePath(check = executable) {
  const node = [
    "/opt/homebrew/bin/node",
    "/usr/local/bin/node",
    "/usr/bin/node",
    process.execPath,
  ].find((p) => isAbsolute(p) && basename(p) === "node" && check(p));
  if (!node) throw Error("Install Node.js to schedule alarms");
  return node;
}
export function ensureRunnerDeployed(script: string, assetsPath?: string) {
  deployIfChanged(script, assetsPath);
  return runnerPath();
}
const companions = ["alarm-alert", "extension-icon.png"];
function compileHudInBackground(swiftSource: string, binDir: string) {
  const swiftTarget = join(binDir, "AlarmAlert.swift");
  const binTarget = join(binDir, "alarm-alert");
  const bytes = readFileSync(swiftSource);
  const unchanged =
    existsSync(swiftTarget) &&
    readFileSync(swiftTarget).equals(bytes) &&
    executable(binTarget);
  if (unchanged) return;
  atomicWrite(swiftTarget, bytes, 0o600);
  if (!executable("/usr/bin/swiftc")) return;
  const tmpBin = join(binDir, `alarm-alert.${process.pid}.tmp`);
  const child = spawn(
    "/bin/sh",
    [
      "-c",
      '/usr/bin/swiftc -O -parse-as-library -framework AppKit -framework SwiftUI "$1" -o "$2" && /bin/chmod 755 "$2" && /bin/mv -f "$2" "$3" || /bin/rm -f "$2"',
      "_",
      swiftTarget,
      tmpBin,
      binTarget,
    ],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
}
function deployIfChanged(
  script: string,
  assetsPath = join(process.cwd(), "assets"),
) {
  const file = runnerPath();
  const binDir = dirname(file);
  mkdirSync(binDir, { recursive: true, mode: 0o700 });
  let deployedHudBinary = false;
  for (const name of companions) {
    const target = join(binDir, name);
    const source = join(assetsPath, name);
    if (!existsSync(source)) continue;
    if (name === "alarm-alert") deployedHudBinary = true;
    const bytes = readFileSync(source);
    if (
      !existsSync(target) ||
      !readFileSync(target).equals(bytes) ||
      (name === "alarm-alert" && !executable(target))
    )
      atomicWrite(target, bytes, name === "alarm-alert" ? 0o755 : 0o600);
  }
  if (!deployedHudBinary) {
    const swiftSource = join(assetsPath, "AlarmAlert.swift");
    if (existsSync(swiftSource)) compileHudInBackground(swiftSource, binDir);
  }
  if (existsSync(file) && readFileSync(file, "utf8") === script) return false;
  atomicWrite(file, script);
  return true;
}
const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function buildLaunchAgentPlist(
  node: string,
  wake: Date,
  launchAgentsDir = agentsDir(),
) {
  if (!isAbsolute(node)) throw Error("Node path must be absolute");
  return `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>Label</key><string>${label}</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(runnerPath())}</string></array>
<key>EnvironmentVariables</key><dict><key>RAYCAST_ALARM_DATA_DIR</key><string>${xml(getDataDir())}</string><key>RAYCAST_ALARM_AGENTS_DIR</key><string>${xml(launchAgentsDir)}</string></dict>
<key>AbandonProcessGroup</key><true/>
<key>StartCalendarInterval</key><dict>
<key>Month</key><integer>${wake.getMonth() + 1}</integer>
<key>Day</key><integer>${wake.getDate()}</integer>
<key>Hour</key><integer>${wake.getHours()}</integer>
<key>Minute</key><integer>${wake.getMinutes()}</integer>
</dict></dict></plist>`;
}
export function isRunner(lock: RunnerLock, exec: Execute = execute) {
  if (!Number.isSafeInteger(lock.pid) || lock.pid <= 1) return false;
  try {
    const command = exec("/bin/ps", [
      "-ww",
      "-p",
      String(lock.pid),
      "-o",
      "command=",
    ]).trim();
    return (
      command.endsWith(" " + runnerPath()) &&
      basename(command.slice(0, -runnerPath().length - 1)) === "node"
    );
  } catch {
    return false;
  }
}
export function stopRingingAlarms(
  dismissIds: string[],
  snoozeIds: string[],
  exec: Execute = execute,
  signal: (pid: number, sig: NodeJS.Signals) => void = process.kill,
) {
  const lock = readRunnerLock();
  if (
    !lock ||
    !lock.alarmIds.some(
      (id) => dismissIds.includes(id) || snoozeIds.includes(id),
    )
  )
    return;
  writeStopSignal({
    sessionId: lock.sessionId,
    dismissIds,
    snoozeIds,
    requestedAt: new Date().toISOString(),
  });
  if (isRunner(lock, exec) && readRunnerLock()?.sessionId === lock.sessionId) {
    try {
      signal(lock.pid, "SIGUSR1");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ESRCH") throw e;
    }
  }
}
function deferReload() {
  const child = spawn(
    process.execPath,
    [runnerPath(), "--reload", String(process.pid)],
    { detached: true, stdio: "ignore" },
  );
  child.unref();
}
interface SyncOptions {
  caller: "runner" | "raycast" | "reload";
  assetsPath?: string;
  now?: Date;
  launchAgentsDir?: string;
  node?: string;
  exec?: Execute;
  defer?: () => void;
}
const statusFile = () => join(getDataDir(), "scheduler-status.json");
function lastError(): string | undefined {
  try {
    return JSON.parse(readFileSync(statusFile(), "utf8")).error;
  } catch {
    return undefined;
  }
}
function matchesLoaded(output: string, node: string, wake: Date) {
  const lines = output.split("\n").map((x) => x.trim());
  return (
    lines.includes("program = " + node) &&
    lines.includes(runnerPath()) &&
    Object.entries({
      Month: wake.getMonth() + 1,
      Day: wake.getDate(),
      Hour: wake.getHours(),
      Minute: wake.getMinutes(),
    }).every(([key, value]) => lines.includes('"' + key + '" => ' + value))
  );
}
export function ensureScheduleHealthy(
  options: SyncOptions = { caller: "raycast" },
) {
  return schedule(options, true);
}
export function syncSchedule(options: SyncOptions) {
  if (options.caller === "runner") return (options.defer ?? deferReload)();
  return schedule(options, false);
}
function schedule(
  {
    caller,
    assetsPath,
    now: clock,
    launchAgentsDir = agentsDir(),
    node,
    exec = execute,
  }: SyncOptions,
  checkOnly: boolean,
) {
  withLock(() => {
    try {
      const alarm = findNextScheduledAlarm(readStore().alarms);
      const file = join(launchAgentsDir, label + ".plist");
      if (checkOnly && !alarm && !existsSync(file) && !lastError()) return;
      const lock = readRunnerLock();
      const active = lock && isRunner(lock, exec);
      const ctl = (...args: string[]) => exec("/bin/launchctl", args);
      const unload = () => {
        try {
          ctl("bootout", service);
        } catch (e) {
          const message = String(e);
          if (
            !/No such process|Could not find (?:specified )?service|Boot-out failed: 3:/.test(
              message,
            )
          )
            throw e;
        }
      };

      if (!alarm) {
        if (active) return;
        unload();
        rmSync(file, { force: true });
      } else {
        const redeployed =
          caller === "raycast" &&
          deployIfChanged(buildRunnerScript(assetsPath), assetsPath);
        const binary = node ?? nodePath();
        if (!executable(binary)) throw Error("Node is not executable");
        const now = clock ?? new Date(),
          target = Date.parse(alarm.nextTriggerAt!);
        const near = target - +now <= 75000;
        // Preserve the preceding-minute schedule as the target enters the
        // kickstart window. A runner may already be waiting for the exact second.
        const wake = new Date(target - 60000);
        wake.setSeconds(0, 0);
        const xml = buildLaunchAgentPlist(binary, wake, launchAgentsDir);
        const matches = existsSync(file) && readFileSync(file, "utf8") === xml;
        if (!matches) {
          mkdirSync(launchAgentsDir, { recursive: true });
          atomicWrite(file, xml);
        }
        if (active) return;
        if (checkOnly && matches && !redeployed && !lastError()) {
          let output = "";
          try {
            output = ctl("print", service);
          } catch {
            /* unloaded */
          }
          if (matchesLoaded(output, binary, wake)) {
            if ((near || +wake <= +now) && !output.includes("state = running"))
              ctl("kickstart", service);
            return;
          }
        }
        unload();
        ctl("bootstrap", domain, file);
        ctl("print", service);
        if (near || +wake <= (clock?.getTime() ?? Date.now()))
          ctl("kickstart", service);
      }
      rmSync(statusFile(), { force: true });
    } catch (error) {
      atomicWrite(
        statusFile(),
        JSON.stringify({ error: String(error), at: new Date().toISOString() }),
      );
      throw error;
    }
  }, "schedule.lock");
}
export function getHealthStatus(exec: Execute = execute) {
  try {
    const error = lastError();
    if (error) return "Scheduler error · " + error;
    const file = join(agentsDir(), label + ".plist");
    if (!existsSync(file)) return "Scheduler inactive";
    const plist = readFileSync(file, "utf8");
    const binary = plist
      .match(/<array><string>([^<]+)<\/string>/)?.[1]
      ?.replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&");
    if (!binary || basename(binary) !== "node" || !executable(binary))
      return "Node missing or not executable";
    if (!existsSync(runnerPath())) return "Scheduler runner missing";
    const output = exec("/bin/launchctl", ["print", service]);
    if (
      !output.split("\n").some((line) => line.trim() === "program = " + binary)
    )
      return "Scheduler configuration out of date";
    return "Scheduler loaded";
  } catch {
    return "Scheduler inactive";
  }
}
export function uninstallScheduler() {
  if (readStore().alarms.some((a) => a.enabled))
    throw Error("Turn off active alarms first");
  syncSchedule({ caller: "raycast" });
  for (const name of [...companions, "AlarmAlert.swift"])
    rmSync(join(dirname(runnerPath()), name), { force: true });
  rmSync(runnerPath(), { force: true });
}
let preview: ChildProcess | null = null;
export function stopSoundPreview() {
  preview?.kill();
  preview = null;
}
export function previewSound(sound: string, volume: number) {
  stopSoundPreview();

  const child = spawn(
    "/usr/bin/afplay",
    ["-v", String(volume), "-t", "4", resolveSoundPath(sound)],
    { stdio: "ignore" },
  );
  preview = child;
  const clear = () => {
    if (preview === child) preview = null;
  };
  child.once("error", clear);
  child.once("exit", clear);
}

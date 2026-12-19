import { runAppleScript } from "@raycast/utils";
import { execFile, spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

/**
 * Expand a leading `~/` (or bare `~`) to the current user's home directory.
 */
export function resolveHomePath(filePath: string): string {
  const trimmed = filePath.trim();
  if (trimmed === "~") {
    return os.homedir();
  }
  if (trimmed.startsWith("~/")) {
    return path.join(os.homedir(), trimmed.slice(2));
  }
  return trimmed;
}

/**
 * Parse a space-separated CLI flag string into an argument array while preserving quoted segments.
 */
export function parseFlags(input: string): string[] {
  const flags: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current.length > 0) {
        flags.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }

  if (current.length > 0) {
    flags.push(current);
  }

  return flags;
}

/**
 * Execute `emulator -list-avds` and return the trimmed list of AVD names.
 */
export async function listAvds(emulatorPath: string): Promise<string[]> {
  const resolvedPath = resolveHomePath(emulatorPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Emulator binary not found at: ${resolvedPath}`);
  }

  const { stdout } = await execFileAsync(resolvedPath, ["-list-avds"], {
    timeout: 10000,
  });

  return stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

const STARTUP_VERIFY_MS = 750;

function formatStartupError(stderrText: string, code: number | null, signal: NodeJS.Signals | null): string {
  const lines = stderrText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) {
    return signal ? `Emulator exited with signal ${signal}` : `Emulator exited with code ${code ?? "unknown"}`;
  }
  const errorLines = lines.filter((line) => /error|fatal|unknown|invalid|panick|failed/i.test(line));
  const picked = (errorLines.length > 0 ? errorLines : lines).slice(-4).join(" | ");
  return picked.length > 300 ? `${picked.slice(0, 297)}...` : picked;
}

/**
 * Spawn the Android emulator detached in the background with the given AVD name and flags,
 * verifying it does not exit immediately with a startup error.
 */
export async function launchAvd(emulatorPath: string, avdName: string, flags: string[]): Promise<void> {
  const resolvedPath = resolveHomePath(emulatorPath);
  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Emulator binary not found at: ${resolvedPath}`);
  }

  const errLogPath = path.join(
    os.tmpdir(),
    `raycast-avd-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.log`,
  );
  const errFd = fs.openSync(errLogPath, "w+");

  let child: ReturnType<typeof spawn>;
  try {
    child = spawn(resolvedPath, ["-avd", avdName, ...flags], {
      detached: true,
      stdio: ["ignore", "ignore", errFd],
      env: process.env,
    });
  } catch (err) {
    try {
      fs.closeSync(errFd);
    } catch {
      // Ignore close errors.
    }
    try {
      fs.unlinkSync(errLogPath);
    } catch {
      // Ignore unlink errors.
    }
    throw err;
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;

    const cleanup = (readError: boolean): string => {
      let stderrText = "";
      try {
        fs.closeSync(errFd);
      } catch {
        // Ignore close errors.
      }
      if (readError) {
        try {
          stderrText = fs.readFileSync(errLogPath, "utf8");
        } catch {
          // Ignore read errors.
        }
      }
      try {
        fs.unlinkSync(errLogPath);
      } catch {
        // Ignore unlink errors.
      }
      return stderrText;
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("exit", onExit);
      cleanup(false);
      reject(err);
    };

    const onExit = (code: number | null, signal: NodeJS.Signals | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      child.removeListener("error", onError);
      const stderrText = cleanup(true);
      if (code !== 0 || signal !== null) {
        reject(new Error(formatStartupError(stderrText, code, signal)));
      } else {
        resolve();
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.removeListener("error", onError);
      child.removeListener("exit", onExit);
      cleanup(false);
      child.unref();
      resolve();
    }, STARTUP_VERIFY_MS);

    child.once("error", onError);
    child.once("exit", onExit);
  });
}

/**
 * Sort AVDs so recently launched ones appear first (descending by launch timestamp),
 * while never-launched AVDs remain after them in their original default order.
 */
export function sortAvdsByLastLaunched(avds: string[], lastLaunched: Record<string, number>): string[] {
  return avds
    .map((name, index) => ({ name, index }))
    .sort((a, b) => {
      const rawA = Object.prototype.hasOwnProperty.call(lastLaunched, a.name) ? lastLaunched[a.name] : undefined;
      const rawB = Object.prototype.hasOwnProperty.call(lastLaunched, b.name) ? lastLaunched[b.name] : undefined;
      const hasA = typeof rawA === "number" && Number.isFinite(rawA);
      const hasB = typeof rawB === "number" && Number.isFinite(rawB);

      if (hasA && hasB) {
        return rawB !== rawA ? rawB - rawA : a.index - b.index;
      }
      if (hasA) return -1;
      if (hasB) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.name);
}

/** An Android emulator that is currently running on the host. */
export interface RunningAvd {
  name: string;
  /** e.g. emulator-5554, when the device has registered with adb. */
  serial?: string;
  /** PID of the emulator process, when it could be determined. */
  pid?: number;
}

const EMULATOR_SERIAL_PATTERN = /^emulator-(\d+)$/;

/** Resolve the adb binary that belongs to the configured emulator installation. */
export function resolveAdbPath(emulatorPath: string): string {
  const resolvedEmulatorPath = resolveHomePath(emulatorPath);
  const candidates: string[] = [];

  if (path.isAbsolute(resolvedEmulatorPath)) {
    candidates.push(path.resolve(path.dirname(resolvedEmulatorPath), "..", "platform-tools", "adb"));
  }

  for (const envName of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) {
    const sdkPath = process.env[envName];
    if (sdkPath) {
      candidates.push(path.join(sdkPath, "platform-tools", "adb"));
    }
  }
  candidates.push("adb");

  return candidates.find((candidate) => candidate === "adb" || fs.existsSync(candidate)) ?? "adb";
}

function findExecutableOnPath(command: string): string | null {
  for (const directory of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!directory) {
      continue;
    }
    const candidate = path.join(directory, command);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch {
      // Keep looking in the next PATH directory.
    }
  }
  return null;
}

/**
 * Resolve the emulator binary from the optional preference, the Android SDK environment
 * variables, the default macOS SDK location, or PATH.
 */
export function resolveEmulatorPath(preferredPath?: string): string {
  const trimmedPreference = preferredPath?.trim();
  if (trimmedPreference) {
    const preferred = resolveHomePath(trimmedPreference);
    if (preferred.includes(path.sep)) {
      return preferred;
    }
    return findExecutableOnPath(preferred) ?? preferred;
  }

  const candidates: string[] = [];
  for (const envName of ["ANDROID_HOME", "ANDROID_SDK_ROOT"]) {
    const sdkPath = process.env[envName]?.trim();
    if (sdkPath) {
      candidates.push(path.join(resolveHomePath(sdkPath), "emulator", "emulator"));
    }
  }
  candidates.push(path.join(os.homedir(), "Library", "Android", "sdk", "emulator", "emulator"));
  candidates.push(path.join(os.homedir(), "Android", "Sdk", "emulator", "emulator"));
  candidates.push("/opt/homebrew/share/android-commandlinetools/emulator/emulator");
  candidates.push("/usr/local/share/android-commandlinetools/emulator/emulator");
  const emulatorOnPath = findExecutableOnPath("emulator");
  if (emulatorOnPath) {
    candidates.push(emulatorOnPath);
  }

  return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[0];
}

/** Extract the console port (also the adb port) from an emulator serial such as emulator-5554. */
export function getEmulatorConsolePort(serial: string): number | null {
  const match = EMULATOR_SERIAL_PATTERN.exec(serial);
  if (!match) {
    return null;
  }
  const port = Number(match[1]);
  return Number.isInteger(port) ? port : null;
}

/**
 * Parse the output of `ps -axo pid=,command=` and find emulator processes that were
 * started with `-avd <name>`. When the launcher and its qemu child both match, the
 * qemu process is preferred because it owns the emulator window.
 */
export function parseEmulatorProcesses(psOutput: string): Array<{ name: string; pid: number }> {
  const byName = new Map<string, { name: string; pid: number; isQemu: boolean }>();

  for (const line of psOutput.split(/\r?\n/)) {
    const pidMatch = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (!pidMatch) {
      continue;
    }
    const pid = Number(pidMatch[1]);
    const command = pidMatch[2];
    if (!command.includes("emulator") && !command.includes("qemu-system")) {
      continue;
    }

    const avdMatch =
      /(?:^|\s)-avd(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(command) ??
      /(?:^|\s)@(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(command);
    if (!avdMatch) {
      continue;
    }
    const name = avdMatch[1] ?? avdMatch[2] ?? avdMatch[3];
    if (!name) {
      continue;
    }

    const isQemu = command.includes("qemu-system");
    const existing = byName.get(name);
    if (!existing || (isQemu && !existing.isQemu)) {
      byName.set(name, { name, pid, isQemu });
    }
  }

  return Array.from(byName.values(), ({ name, pid }) => ({ name, pid }));
}

async function listEmulatorProcesses(): Promise<Array<{ name: string; pid: number }>> {
  try {
    const { stdout } = await execFileAsync("ps", ["-axo", "pid=,command="], { timeout: 5000 });
    return parseEmulatorProcesses(stdout);
  } catch {
    return [];
  }
}

async function findEmulatorPidBySerial(serial: string): Promise<number | null> {
  const port = getEmulatorConsolePort(serial);
  if (port === null) {
    return null;
  }

  try {
    const { stdout } = await execFileAsync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"], { timeout: 3000 });
    const pid = Number(stdout.trim().split(/\s+/)[0]);
    if (Number.isInteger(pid) && pid > 0) {
      return pid;
    }
  } catch {
    // lsof exits with a non-zero code when no process listens on the port.
  }
  return null;
}

/**
 * Return all currently running Android emulators. adb gives us the exact AVD name and
 * serial; a process scan also catches emulators that are still booting or not registered
 * with adb yet.
 */
export async function listRunningAvds(emulatorPath: string): Promise<RunningAvd[]> {
  const adbPath = resolveAdbPath(emulatorPath);
  const byName = new Map<string, RunningAvd>();

  try {
    const { stdout } = await execFileAsync(adbPath, ["devices"], { timeout: 5000 });
    const serials = stdout
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/)[0])
      .filter((serial) => EMULATOR_SERIAL_PATTERN.test(serial));

    await Promise.all(
      serials.map(async (serial) => {
        try {
          const { stdout: nameOutput } = await execFileAsync(adbPath, ["-s", serial, "emu", "avd", "name"], {
            timeout: 5000,
          });
          const name = nameOutput
            .split(/\r?\n/)
            .map((line) => line.trim())
            .find((line) => line.length > 0 && line !== "OK" && !line.startsWith("error"));
          if (name) {
            byName.set(name, { name, serial });
          }
        } catch {
          // The device may still be booting; the process scan below can still find it.
        }
      }),
    );
  } catch {
    // adb is unavailable; fall back to scanning emulator processes.
  }

  for (const process of await listEmulatorProcesses()) {
    const existing = byName.get(process.name);
    if (existing) {
      existing.pid ??= process.pid;
    } else {
      byName.set(process.name, { name: process.name, pid: process.pid });
    }
  }

  return Array.from(byName.values());
}

/**
 * Put running AVDs first (in last-launched order), then the remaining AVDs in their
 * previous order.
 */
export function sortAvdsByRunning(
  avds: string[],
  lastLaunched: Record<string, number>,
  runningNames: ReadonlySet<string>,
): string[] {
  const sorted = sortAvdsByLastLaunched(avds, lastLaunched);
  return [...sorted.filter((name) => runningNames.has(name)), ...sorted.filter((name) => !runningNames.has(name))];
}

const AX_FOCUS_SCRIPT = [
  'ObjC.import("AppKit");',
  'ObjC.import("ApplicationServices");',
  "function run(argv) {",
  "  var pid = Number(argv[0]);",
  "  var needle = argv[1] || '';",
  "  var appElement = $.AXUIElementCreateApplication(pid);",
  "  var windowsRef = Ref();",
  "  var windowsError = $.AXUIElementCopyAttributeValue(appElement, $('AXWindows'), windowsRef);",
  "  if (windowsError !== 0) return 'windows-error:' + windowsError;",
  "  var windows = ObjC.castRefToObject(windowsRef[0]);",
  "  var chosen = null;",
  "  var fallback = null;",
  "  for (var i = 0; i < windows.count; i++) {",
  "    var windowElement = windows.objectAtIndex(i);",
  "    var titleRef = Ref();",
  "    $.AXUIElementCopyAttributeValue(windowElement, $('AXTitle'), titleRef);",
  "    var title = titleRef[0] ? ObjC.unwrap(ObjC.castRefToObject(titleRef[0])) : '';",
  "    var subroleRef = Ref();",
  "    $.AXUIElementCopyAttributeValue(windowElement, $('AXSubrole'), subroleRef);",
  "    var subrole = subroleRef[0] ? ObjC.unwrap(ObjC.castRefToObject(subroleRef[0])) : '';",
  "    if (needle && title.indexOf(needle) >= 0 && title.indexOf('Extended Controls') < 0) { chosen = windowElement; break; }",
  "    if (!fallback && subrole === 'AXStandardWindow') fallback = windowElement;",
  "  }",
  "  if (!chosen) chosen = fallback;",
  "  if (!chosen) return 'no-window';",
  "  var raiseError = $.AXUIElementPerformAction(chosen, $('AXRaise'));",
  "  var frontError = $.AXUIElementSetAttributeValue(appElement, $('AXFrontmost'), $.NSNumber.numberWithBool(true));",
  "  var frontPid = -1;",
  "  for (var attempt = 0; attempt < 8; attempt++) {",
  "    var front = $.NSWorkspace.sharedWorkspace.frontmostApplication;",
  "    frontPid = front ? Number(front.processIdentifier) : -1;",
  "    if (frontPid === pid) break;",
  "    $.NSThread.sleepForTimeInterval(0.05);",
  "  }",
  "  return JSON.stringify({ raiseError: raiseError, frontError: frontError, frontPid: frontPid });",
  "}",
].join("\n");

const ACTIVATE_APP_SCRIPT = [
  'ObjC.import("AppKit");',
  "function run(argv) {",
  "  var pid = Number(argv[0]);",
  "  var app = $.NSRunningApplication.runningApplicationWithProcessIdentifier(pid);",
  '  if (!app || app.isNil()) return "not-found";',
  "  if (!app.activateWithOptions(3)) return 'failed';",
  "  var frontPid = -1;",
  "  for (var attempt = 0; attempt < 10; attempt++) {",
  "    var front = $.NSWorkspace.sharedWorkspace.frontmostApplication;",
  "    frontPid = front ? Number(front.processIdentifier) : -1;",
  "    if (frontPid === pid) break;",
  "    $.NSThread.sleepForTimeInterval(0.05);",
  "  }",
  "  return String(frontPid);",
  "}",
].join("\n");

async function runJavaScriptForAutomation(script: string, args: string[] = []): Promise<string> {
  const stdout = await runAppleScript(script, args, {
    language: "JavaScript",
    timeout: 10000,
  });
  return stdout.trim();
}

/**
 * Raise the emulator's main window and make its process frontmost through the Accessibility
 * API. Addressing the window directly by PID is essential here because two emulator
 * processes have the same process name, which System Events cannot distinguish reliably.
 */
async function focusWithAccessibilityApi(running: RunningAvd, pid: number): Promise<boolean> {
  const port = running.serial ? getEmulatorConsolePort(running.serial) : null;
  const needle = port === null ? running.name : `:${port}`;

  try {
    const output = await runJavaScriptForAutomation(AX_FOCUS_SCRIPT, [String(pid), needle]);
    if (!output.startsWith("{")) {
      return false;
    }
    const result = JSON.parse(output) as { frontPid?: number };
    return result.frontPid === pid;
  } catch {
    return false;
  }
}

/**
 * AppKit activation is a fallback only: for some apps (such as this Qt-based emulator) it
 * returns true without actually focusing them, so verify who is frontmost afterwards.
 */
async function activateWithAppKit(pid: number): Promise<boolean> {
  try {
    const frontPid = Number(await runJavaScriptForAutomation(ACTIVATE_APP_SCRIPT, [String(pid)]));
    return frontPid === pid;
  } catch {
    return false;
  }
}

/**
 * Bring the window of an already running emulator to the front.
 */
export async function focusAvdWindow(running: RunningAvd): Promise<void> {
  let pid = running.pid ?? null;
  if (pid === null && running.serial) {
    pid = await findEmulatorPidBySerial(running.serial);
  }
  if (pid === null) {
    pid = (await listEmulatorProcesses()).find((process) => process.name === running.name)?.pid ?? null;
  }
  if (pid === null) {
    throw new Error(`Cannot find a running emulator process for "${running.name}".`);
  }

  if (await focusWithAccessibilityApi(running, pid)) {
    return;
  }
  if (await activateWithAppKit(pid)) {
    return;
  }

  throw new Error(
    "Unable to focus the emulator window. Allow Raycast in System Settings → Privacy & Security → Accessibility, then try again.",
  );
}

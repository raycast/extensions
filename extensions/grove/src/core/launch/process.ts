import { ChildProcess, execFile, spawn, SpawnOptions } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { LaunchSpec } from "./model";
import { quoteWindowsArg, splitPosixCommandLine, windowsCommandLine } from "./quote";
import { envValue } from "../paths";
import { resolveExecutable } from "./resolve";

/** Windows' code for "the user said no to the UAC prompt". */
const ERROR_CANCELLED = 1223;

export interface StartOptions {
  env?: NodeJS.ProcessEnv;
  /** Windows, through the shell: start the window hidden. For tests. */
  hidden?: boolean;
}

/**
 * Starts what a spec describes and leaves it running on its own. Resolves once it has started
 * (undefined) or failed (a message for the user: "Cancelled." when UAC was refused).
 *
 * Windows: programs found on PATH start directly with the command line exactly as built
 * (.cmd and .bat through cmd.exe); anything else (shell opens, elevation, and commands not on
 * PATH, which the shell may still find through App Paths) goes through PowerShell's Start-Process.
 * macOS: shell opens use `open` (with -a for an app); programs get their arguments as a list.
 */
export function startProcess(spec: LaunchSpec, options: StartOptions = {}): Promise<string | undefined> {
  return process.platform === "win32" ? startWindows(spec, options) : startPosix(spec, options);
}

function startWindows(spec: LaunchSpec, options: StartOptions): Promise<string | undefined> {
  const env = childEnv(options.env);
  const resolved = spec.shell || spec.admin ? undefined : resolveExecutable(spec.file, { env });
  if (!resolved) {
    return shellExecute(spec, env, options.hidden === true);
  }
  const line = typeof spec.args === "string" ? spec.args.trim() : windowsCommandLine(spec.args);
  const cwd = existingFolder(spec.cwd);
  const name = path.basename(resolved);
  if (/\.(cmd|bat)$/i.test(resolved)) {
    // Node refuses to run batch files directly. cmd /s strips the outer quotes and runs the rest.
    // Note that cmd still reads & | < > ^ outside quotes and expands %VARIABLES% in the line.
    const comspec = envValue(env, "ComSpec") ?? "cmd.exe";
    const command = `"${quoteWindowsArg(resolved)}${line ? ` ${line}` : ""}"`;
    return spawnDetached(comspec, ["/d", "/s", "/c", command], name, {
      argv0: quoteWindowsArg(comspec),
      windowsVerbatimArguments: true,
      windowsHide: true,
      env,
      ...(cwd ? { cwd } : {}),
    });
  }
  // windowsHide would also start GUI programs hidden, so it is left off here.
  return spawnDetached(resolved, line ? [line] : [], name, {
    argv0: quoteWindowsArg(resolved),
    windowsVerbatimArguments: true,
    env,
    ...(cwd ? { cwd } : {}),
  });
}

function startPosix(spec: LaunchSpec, options: StartOptions): Promise<string | undefined> {
  const env = childEnv(options.env);
  const cwd = existingFolder(spec.cwd);
  const name = path.basename(spec.file);
  if (spec.admin) {
    return Promise.resolve("Run as administrator is only available on Windows.");
  }
  if (spec.shell) {
    const args = [...(spec.app ? ["-a", spec.app] : []), spec.file];
    return new Promise((resolve) => {
      execFile("/usr/bin/open", args, { env, timeout: 30_000 }, (error, _stdout, stderr) =>
        resolve(error ? `Could not open ${name}: ${(stderr || error.message).trim()}` : undefined),
      );
    });
  }
  const resolved = resolveExecutable(spec.file, { env });
  if (!resolved) {
    return Promise.resolve(`Could not start ${name}: it was not found.`);
  }
  const args = typeof spec.args === "string" ? splitPosixCommandLine(spec.args) : [...spec.args];
  return spawnDetached(resolved, args, name, { env, ...(cwd ? { cwd } : {}) });
}

function spawnDetached(file: string, args: string[], name: string, options: SpawnOptions): Promise<string | undefined> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = spawn(file, args, { ...options, detached: true, stdio: "ignore" });
    } catch (error) {
      resolve(couldNotStart(name, error));
      return;
    }
    child.once("error", (error) => resolve(couldNotStart(name, error)));
    child.once("spawn", () => {
      child.unref();
      resolve(undefined);
    });
  });
}

/** ShellExecute through Windows PowerShell's Start-Process, which also handles the UAC prompt. */
function shellExecute(spec: LaunchSpec, env: NodeJS.ProcessEnv, hidden: boolean): Promise<string | undefined> {
  const line = typeof spec.args === "string" ? spec.args.trim() : windowsCommandLine(spec.args);
  const cwd = existingFolder(spec.cwd);
  const script = [
    "$ErrorActionPreference = 'Stop'",
    "try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false } catch {}",
    `$a = @{ FilePath = ${psString(spec.file)} }`,
    line ? `$a.ArgumentList = ${psString(line)}` : "",
    cwd ? `$a.WorkingDirectory = ${psString(cwd)}` : "",
    spec.admin ? "$a.Verb = 'RunAs'" : "",
    hidden ? "$a.WindowStyle = 'Hidden'" : "",
    "try { Start-Process @a } catch {",
    "  $e = $_.Exception",
    `  while ($e) { if ($e.NativeErrorCode -eq ${ERROR_CANCELLED}) { exit ${ERROR_CANCELLED} }; $e = $e.InnerException }`,
    "  [Console]::Error.WriteLine($_.Exception.Message)",
    "  exit 1",
    "}",
  ]
    .filter((l) => l.length > 0)
    .join("\n");
  const systemRoot = envValue(env, "SystemRoot");
  const powerShell = systemRoot
    ? path.win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    : "powershell.exe";
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const name = path.win32.basename(spec.file);
  return new Promise((resolve) => {
    execFile(
      powerShell,
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded],
      { env, windowsHide: true, encoding: "utf8" },
      (error, _stdout, stderr) => {
        if (!error) {
          resolve(undefined);
        } else if (error.code === ERROR_CANCELLED) {
          resolve("Cancelled.");
        } else {
          resolve(`Could not start ${name}: ${(withoutBom(stderr) || error.message).trim()}`);
        }
      },
    );
  });
}

/** A PowerShell single-quoted string; PowerShell also takes the curly quotes ‘ ’ ‚ ‛ as quotes. */
function psString(text: string): string {
  return `'${text.replace(/['‘’‚‛]/g, "$&$&")}'`;
}

/** The environment for started programs, minus what would make Electron apps run as plain Node. */
function childEnv(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const result = { ...env };
  delete result.ELECTRON_RUN_AS_NODE;
  return result;
}

function existingFolder(folder: string | undefined): string | undefined {
  if (!folder) {
    return undefined;
  }
  try {
    return fs.statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? folder : undefined;
  } catch {
    return undefined;
  }
}

/** Text without a leading byte order mark. */
function withoutBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function couldNotStart(name: string, error: unknown): string {
  return `Could not start ${name}: ${error instanceof Error ? error.message : String(error)}`;
}

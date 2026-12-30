import { getPreferenceValues } from "@raycast/api";
import { logger } from "@chrismessina/raycast-logger";
import { execFile, execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { BufferTooSmallError, InvalidPathError, NotInstalledError, NotRunningError, TimedOutError } from "./cli-errors";

const APP_PATH = "/Applications/Tailscale.app";
const APP_CLI_PATH = `${APP_PATH}/Contents/MacOS/Tailscale`;

const CLI_CANDIDATES = [
  APP_CLI_PATH,
  join(homedir(), "Applications/Tailscale.app/Contents/MacOS/Tailscale"),
  "/opt/homebrew/bin/tailscale", // Homebrew formula, Apple silicon
  "/usr/local/bin/tailscale", // Homebrew formula on Intel, or the app's "Install CLI" link
];

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BUFFER_MB = 10;

const log = logger.child("[CLI]");

export function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path;
}

export function appBundleFor(cliPath: string | undefined): string | undefined {
  try {
    const real = cliPath ? realpathSync(cliPath) : "";
    const end = real.indexOf(".app/");
    if (end !== -1) return real.slice(0, end + ".app".length);
  } catch {
    // An unresolvable path falls back to the default location.
  }
  return existsSync(APP_PATH) ? APP_PATH : undefined;
}

function configuredCliPath(): string | undefined {
  const path = getPreferenceValues<Preferences>().tailscalePath?.trim();
  return path ? expandHome(path) : undefined;
}

export function detectCliPath(): string | undefined {
  return CLI_CANDIDATES.find(isExecutable);
}

export type CliLocation = { path: string; source: "preference" | "detected" };

export function resolveCli(): CliLocation {
  const configured = configuredCliPath();
  if (configured) {
    if (isExecutable(configured)) return { path: configured, source: "preference" };
    log.debug("Tailscale CLI Path preference points to a missing file", { configured });
    throw new InvalidPathError(configured);
  }
  const detected = detectCliPath();
  if (detected) return { path: detected, source: "detected" };
  log.debug("No Tailscale CLI found", { probed: CLI_CANDIDATES });
  throw new NotInstalledError();
}

function maxBufferBytes(): number {
  const mb = Number(getPreferenceValues<Preferences>().tailscaleExecMaxBuffersMB);
  return (Number.isFinite(mb) && mb > 0 ? mb : DEFAULT_MAX_BUFFER_MB) * 1024 * 1024;
}

type ExecError = NodeJS.ErrnoException & { stderr?: string | Buffer; stdout?: string | Buffer; killed?: boolean };

function classify(err: unknown, path: string): Error {
  if (!(err instanceof Error)) return new Error(String(err));
  const { code, stderr, stdout, killed } = err as ExecError;
  const errText = String(stderr ?? "").trim();
  const outText = String(stdout ?? "").trim();
  if (code === "ENOENT" || code === "EACCES") return new InvalidPathError(path);
  if (code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" || code === "ENOBUFS") return new BufferTooSmallError();
  if (errText.includes("is Tailscale running?") || errText.includes("failed to connect to local Tailscale")) {
    return new NotRunningError();
  }
  if (killed || code === "ETIMEDOUT") return new TimedOutError({ cause: err });
  return new Error([outText, errText].filter(Boolean).join("\n") || err.message, { cause: err });
}

function fail(err: unknown, path: string, args: string[], level: "warn" | "debug" = "warn"): never {
  const classified = classify(err, path);
  log[level](`tailscale ${args.join(" ")} failed`, {
    path,
    error: classified.constructor.name,
    message: classified.message,
  });
  throw classified;
}

function execOptions(timeout: number) {
  // TAILSCALE_BE_CLI makes the app binary behave as the CLI.
  return { maxBuffer: maxBufferBytes(), timeout, env: { ...process.env, TAILSCALE_BE_CLI: "1" } };
}

const execFileAsync = promisify(execFile);

export async function tailscale(args: string[], { timeout = DEFAULT_TIMEOUT_MS } = {}): Promise<string> {
  const { path, source } = resolveCli();
  const done = log.time(`tailscale ${args.join(" ")}`);
  try {
    const { stdout } = await execFileAsync(path, args, execOptions(timeout));
    done({ path, source, bytes: stdout.length });
    return stdout.trim();
  } catch (err) {
    fail(err, path, args);
  }
}

/** For the menu bar, which polls every 10 seconds: failures are expected there, so they log at debug level. */
export function tailscaleSync(args: string[], resolvedPath: string, timeout: number): string {
  try {
    return execFileSync(resolvedPath, args, { ...execOptions(timeout), encoding: "utf8" }).trim();
  } catch (err) {
    fail(err, resolvedPath, args, "debug");
  }
}

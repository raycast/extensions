import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { childEnv } from "./cli.ts";
import { CONFIG_PATH, loadConfig } from "./config.ts";
import { removeLocalData } from "./service.ts";

/** Onboarding helpers: finding the dependencies, linking signal-cli as a device, writing the config. */

export const BREW_PATHS = ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"];
export const SIGNAL_CLI_PATHS = ["/opt/homebrew/bin/signal-cli", "/usr/local/bin/signal-cli"];
export const INSTALL_COMMAND = "brew install signal-cli";

function firstExisting(paths: (string | undefined)[]): string | undefined {
  return paths.find((p): p is string => !!p && existsSync(p));
}

export function findBrew(paths = BREW_PATHS): string | undefined {
  return firstExisting(paths);
}

/** The configured signal-cli if it exists, otherwise the Homebrew locations. */
export function findSignalCli(configured?: string, paths = SIGNAL_CLI_PATHS): string | undefined {
  return firstExisting([configured, ...paths]);
}

function run(bin: string, args: string[], timeoutMs = 60_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { env: childEnv(), timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).trim()));
      else resolve({ stdout, stderr });
    });
  });
}

/** Runs `signal-cli --version` and returns e.g. "0.14.11". Throws with signal-cli's error output. */
export async function signalCliVersion(bin: string): Promise<string> {
  const { stdout } = await run(bin, ["--version"]);
  const match = /signal-cli\s+(\S+)/.exec(stdout);
  if (!match) throw new Error(`Unexpected output from ${bin} --version: ${stdout.trim()}`);
  return match[1];
}

export function parseAccounts(output: string): string[] {
  return [...output.matchAll(/^Number:\s*(\+\d+)/gm)].map((m) => m[1]);
}

/** Phone numbers of the accounts signal-cli already holds keys for. */
export async function listLinkedAccounts(bin: string): Promise<string[]> {
  const { stdout } = await run(bin, ["listAccounts"]);
  return parseAccounts(stdout);
}

export function deviceName(): Promise<string> {
  return new Promise((resolve) => {
    execFile("/usr/sbin/scutil", ["--get", "ComputerName"], (err, stdout) => {
      const name = !err && stdout.trim() ? stdout.trim() : hostname().replace(/\.local$/, "");
      resolve(`Raycast (${name})`);
    });
  });
}

export interface LinkSession {
  /** The sgnl://linkdevice URI to show as a QR code. */
  uri: Promise<string>;
  /** Resolves with the linked phone number once the phone confirmed; rejects if linking fails or expires. */
  done: Promise<string>;
  cancel(): void;
}

/** Starts `signal-cli link`. It prints the URI, then waits until the phone scans it (or the code expires). */
export function startLink(bin: string, name: string): LinkSession {
  const child = spawn(bin, ["link", "-n", name], { env: childEnv(), stdio: ["ignore", "pipe", "pipe"] });
  let resolveUri!: (uri: string) => void;
  let rejectUri!: (err: Error) => void;
  const uri = new Promise<string>((res, rej) => {
    resolveUri = res;
    rejectUri = rej;
  });
  let cancelled = false;
  let account: string | undefined;
  const output: string[] = [];

  const onLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("sgnl://linkdevice")) resolveUri(trimmed);
    else {
      output.push(trimmed);
      const m = /Associated with:\s*(\+\d+)/.exec(trimmed);
      if (m) account = m[1];
    }
  };
  createInterface({ input: child.stdout }).on("line", onLine);
  createInterface({ input: child.stderr }).on("line", onLine);

  const done = new Promise<string>((resolve, reject) => {
    child.on("error", (err) => {
      const e = new Error(`Could not start signal-cli (${bin}): ${err.message}`);
      rejectUri(e);
      reject(e);
    });
    child.on("close", (code, signal) => {
      if (code === 0 && account) return resolve(account);
      const e = new Error(
        cancelled
          ? "Linking cancelled"
          : `Linking did not complete (${signal ?? `exit ${code}`})${output.length ? `: ${output.slice(-3).join("\n")}` : ""}`,
      );
      rejectUri(e);
      reject(e);
    });
  });
  // Callers may only await one of the two; keep the other from becoming an unhandled rejection.
  uri.catch(() => undefined);
  done.catch(() => undefined);

  return {
    uri,
    done,
    cancel() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      cancelled = true;
      child.kill("SIGTERM");
    },
  };
}

/**
 * Writes the extension config, readable only by the user. Written to a temporary file and renamed, so a
 * command reading it at the same moment never sees half a file.
 */
export function writeConfig(cfg: { account: string; signalCli: string }, path = CONFIG_PATH): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.${process.pid}.tmp`;
  rmSync(tmp, { force: true }); // a leftover would keep its old permissions
  try {
    writeFileSync(tmp, JSON.stringify({ account: cfg.account, signalCli: cfg.signalCli }, null, 2) + "\n", {
      mode: 0o600,
    });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/**
 * Makes `account` the extension's account. When it replaces a different number, that number's local copy
 * (message store, spool, lock in `dataDir`) is deleted first, so two accounts' messages never mix.
 * Close the open service before calling this.
 */
export function adoptAccount(account: string, signalCli: string, dataDir: string, configPath = CONFIG_PATH): void {
  const previous = configured(configPath).account;
  if (previous && previous !== account) removeLocalData(dataDir);
  writeConfig({ account, signalCli }, configPath);
}

/** Runs a Homebrew command (e.g. `install signal-cli`), reporting each output line. */
export function runBrew(brew: string, args: string[], onLine: (line: string) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(brew, args, {
      env: { ...childEnv(), HOMEBREW_NO_ENV_HINTS: "1", NONINTERACTIVE: "1" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const tail: string[] = [];
    const handle = (line: string) => {
      if (!line.trim()) return;
      tail.push(line);
      if (tail.length > 5) tail.shift();
      onLine(line);
    };
    createInterface({ input: child.stdout }).on("line", handle);
    createInterface({ input: child.stderr }).on("line", handle);
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`brew ${args.join(" ")} failed (exit ${code}): ${tail.join("\n")}`)),
    );
  });
}

export const installSignalCli = (brew: string, onLine: (line: string) => void) =>
  runBrew(brew, ["install", "signal-cli"], onLine);

/** Parses `brew outdated --json=v2`: the newer version of signal-cli, if Homebrew knows one. */
export function parseOutdated(json: string): string | undefined {
  const data = JSON.parse(json) as { formulae?: { name: string; current_version?: string }[] };
  return data.formulae?.find((f) => f.name === "signal-cli")?.current_version;
}

/**
 * The newer signal-cli version Homebrew knows about. Homebrew re-downloads its package index first if it
 * is stale. Undefined if signal-cli is current or not installed with Homebrew.
 */
export async function signalCliUpdate(brew: string): Promise<string | undefined> {
  const out = await new Promise<string>((resolve) => {
    execFile(
      brew,
      ["outdated", "--json=v2", "signal-cli"],
      { env: { ...childEnv(), HOMEBREW_NO_AUTO_UPDATE: "1" }, timeout: 30_000 },
      // brew exits 1 when something is outdated; the JSON is on stdout either way.
      (_err, stdout) => resolve(stdout),
    );
  });
  try {
    return parseOutdated(out);
  } catch {
    return undefined;
  }
}

export interface SetupChecks {
  brew?: string;
  signalCli?: string;
  version?: string;
  versionError?: string;
  /** Account from config.json, if the extension is already set up. */
  configured?: string;
  /** Accounts signal-cli holds keys for. */
  accounts: string[];
}

/** Where to look; the defaults are the real locations, tests pass their own. */
export interface SearchOptions {
  configPath?: string;
  brewPaths?: string[];
  signalCliPaths?: string[];
}

function configured(configPath: string): { account?: string; signalCli?: string } {
  try {
    const cfg = loadConfig(configPath);
    return { account: cfg.account, signalCli: cfg.signalCli };
  } catch {
    return {}; // not set up yet
  }
}

/** Everything "Set up Signal" shows: Homebrew, signal-cli and whether it starts, accounts, config. */
export async function checkSetup(opts: SearchOptions = {}): Promise<SetupChecks> {
  const cfg = configured(opts.configPath ?? CONFIG_PATH);
  const checks: SetupChecks = {
    brew: findBrew(opts.brewPaths),
    signalCli: findSignalCli(cfg.signalCli, opts.signalCliPaths),
    configured: cfg.account,
    accounts: [],
  };
  if (!checks.signalCli) return checks;
  try {
    checks.version = await signalCliVersion(checks.signalCli);
    checks.accounts = await listLinkedAccounts(checks.signalCli);
  } catch (err) {
    checks.versionError = (err as Error).message;
  }
  return checks;
}

export type SetupStep = "brew" | "signal-cli" | "runs" | "account";

/** The first step of the checklist that still needs attention (the account step once all else passes). */
export function firstOpenStep(c: SetupChecks): SetupStep {
  if (!c.signalCli) return "signal-cli";
  if (!c.version) return "runs";
  return "account";
}

/** signal-cli's path and version for the settings page, whether or not an account is set up. */
export async function checkSignalCli(
  opts: SearchOptions = {},
): Promise<{ bin?: string; version?: string; error?: string }> {
  const bin = findSignalCli(configured(opts.configPath ?? CONFIG_PATH).signalCli, opts.signalCliPaths);
  if (!bin) return { error: "signal-cli is not installed" };
  try {
    return { bin, version: await signalCliVersion(bin) };
  } catch (err) {
    return { bin, error: (err as Error).message };
  }
}

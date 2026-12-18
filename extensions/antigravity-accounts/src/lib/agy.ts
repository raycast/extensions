import { environment, getPreferenceValues } from "@raycast/api";
import { execFile, execFileSync, spawn } from "child_process";
import { randomUUID } from "crypto";
import {
  agyCachePath,
  detectSystemProxy,
  ensureAgyAuthBinary,
  findAgyBinary,
  isWindows,
} from "./platform";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "fs";
import { homedir } from "os";
import { join } from "path";

/**
 * Thin bridge to the agy-auth CLI (https://github.com/fikrilal/agy-auth).
 * It owns account storage, switching and quota; this extension only renders
 * the JSON it already produces.
 */

export class AgyError extends Error {
  constructor(
    message: string,
    readonly detail = "",
  ) {
    super(message);
    this.name = "AgyError";
  }
}

/**
 * Raycast launches agy-auth directly, without a shell. Windows can only run
 * native executables that way; npm's agy-auth.cmd (and other batch shims)
 * would fail with EINVAL, so only the downloaded native build is accepted.
 */
function isWindowsCommandScript(path: string): boolean {
  return isWindows && /\.(cmd|bat)$/i.test(path);
}

/**
 * The binary must run outside the project workspace: executables inside it are
 * sandboxed to workspace writes, which makes agy-auth fail to update its
 * registry in %APPDATA%. Copy it next to Raycast's support files first.
 */
function preparedBundledBinary(): string | undefined {
  const source = environment.assetsPath
    ? join(environment.assetsPath, "agy-auth", "agy-auth.exe")
    : "";
  if (!source || !existsSync(source)) return undefined;
  try {
    const directory = join(environment.supportPath, "agy-auth");
    const target = join(directory, "agy-auth.exe");
    if (
      !existsSync(target) ||
      statSync(target).size !== statSync(source).size
    ) {
      mkdirSync(directory, { recursive: true });
      copyFileSync(source, target);
    }
    return target;
  } catch {
    return source;
  }
}

export function resolveAgyAuth(): string {
  const configured = getPreferenceValues<Preferences>().agyAuthPath?.trim();
  if (configured) {
    if (isWindowsCommandScript(configured)) {
      throw new AgyError(
        "The selected agy-auth is a Windows command script, which Raycast cannot launch directly.",
        "Choose the native agy-auth.exe, or clear the agy-auth Binary preference to download the verified build.",
      );
    }
    return configured;
  }
  const cached = agyCachePath();
  if (cached && existsSync(cached)) return cached;
  const bundled = preparedBundledBinary();
  if (bundled) return bundled;
  return "agy-auth";
}

/**
 * Raycast's extension host starts with a stripped environment: APPDATA,
 * LOCALAPPDATA and TEMP are missing, and agy-auth needs them to resolve its
 * config directory ("%AppData% is not defined"). Rebuild a usable Windows
 * environment before spawning it.
 */
function homeDirectory(): string {
  const fromEnvironment = process.env.USERPROFILE?.trim();
  if (fromEnvironment) return fromEnvironment;
  try {
    return homedir();
  } catch {
    const drive = process.env.HOMEDRIVE ?? "C:";
    const path = process.env.HOMEPATH ?? "\\Users\\Public";
    return drive + path;
  }
}

function childEnvironment(proxy?: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { ...process.env };
  if (!isWindows) {
    const home = process.env.HOME?.trim() || homedir();
    environment.HOME = home;
    environment.TMPDIR = process.env.TMPDIR?.trim() || "/tmp";
    const extraPaths = [
      join(home, ".local", "bin"),
      "/usr/local/bin",
      "/opt/homebrew/bin",
    ];
    const currentPath = process.env.PATH ?? "";
    environment.PATH = [...extraPaths, currentPath].filter(Boolean).join(":");
    const agyBinary = resolveAgyBinary();
    if (agyBinary) environment.AGY_AUTH_AGY_PATH = agyBinary;
    if (proxy) {
      const url = /^https?:\/\//i.test(proxy) ? proxy : "http://" + proxy;
      environment.HTTPS_PROXY = url;
      environment.HTTP_PROXY = url;
      environment.ALL_PROXY = url;
    }
    return environment;
  }
  const home = homeDirectory();
  environment.USERPROFILE = home;
  environment.APPDATA =
    process.env.APPDATA?.trim() || join(home, "AppData", "Roaming");
  environment.LOCALAPPDATA =
    process.env.LOCALAPPDATA?.trim() || join(home, "AppData", "Local");
  environment.TEMP =
    process.env.TEMP?.trim() || join(environment.LOCALAPPDATA, "Temp");
  environment.TMP = process.env.TMP?.trim() || environment.TEMP;
  const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
  const extraPaths = [
    join(systemRoot, "System32"),
    join(systemRoot, "System32", "WindowsPowerShell", "v1.0"),
    join(home, "scoop", "shims"),
    join(environment.LOCALAPPDATA, "Programs", "Antigravity"),
    join(environment.LOCALAPPDATA, "Microsoft", "WindowsApps"),
  ];
  const currentPath = process.env.Path ?? process.env.PATH ?? "";
  environment.Path = [...extraPaths, currentPath].filter(Boolean).join(";");
  environment.PATH = environment.Path;
  // Quota and token refresh need the OAuth client that lives inside the real
  // antigravity-cli binary; without this the refresh fails and every account
  // reports "refresh_failed" with no quota groups.
  const agyBinary = resolveAgyBinary();
  if (agyBinary) environment.AGY_AUTH_AGY_PATH = agyBinary;
  if (proxy) {
    const url = /^https?:\/\//i.test(proxy) ? proxy : "http://" + proxy;
    environment.HTTPS_PROXY = url;
    environment.HTTP_PROXY = url;
    environment.ALL_PROXY = url;
  }
  return environment;
}

let proxyPromise: Promise<string | undefined> | undefined;

function systemProxy(): Promise<string | undefined> {
  proxyPromise ??= detectProxy();
  return proxyPromise;
}

async function detectProxy(): Promise<string | undefined> {
  const configured = getPreferenceValues<Preferences>().proxyUrl?.trim();
  if (configured) return configured;
  return detectSystemProxy();
}

function extractJson(text: string): string | undefined {
  const start = text.indexOf("{");
  if (start < 0) return undefined;
  const end = text.lastIndexOf("}");
  if (end <= start) return undefined;
  return text.slice(start, end + 1);
}

async function runAgy<T>(args: string[], timeout: number): Promise<T> {
  const proxy = await systemProxy();
  await ensureAgyAuth(proxy);
  const environment = childEnvironment(proxy);

  // execFile spawns the binary directly: no cmd.exe round trip, so the common
  // path stays under ~600 ms even on a cold extension host.
  const payload = await new Promise<string>((resolve, reject) => {
    execFile(
      resolveAgyAuth(),
      args,
      {
        windowsHide: true,
        timeout,
        env: environment,
        maxBuffer: 16 * 1024 * 1024,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        const text = String(stdout ?? "");
        if (error && !extractJson(text)) {
          reject(
            new AgyError(
              "agy-auth failed.",
              (String(stderr ?? "") || error.message).slice(0, 300),
            ),
          );
          return;
        }
        resolve(text);
      },
    );
  });

  const json = extractJson(payload);
  if (!json)
    throw new AgyError("agy-auth returned no JSON.", payload.slice(0, 300));
  let parsed: { error?: { message?: string; hint?: string }; data?: T };
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new AgyError("Could not parse agy-auth output.", json.slice(0, 300));
  }
  if (parsed.error)
    throw new AgyError(
      parsed.error.message ?? "agy-auth reported an error.",
      parsed.error.hint ?? "",
    );
  if (!parsed.data) throw new AgyError("agy-auth returned no data.");
  return parsed.data;
}

export interface AgyQuotaBucket {
  id?: string;
  name?: string;
  window?: string;
  remaining_percent?: number;
  remaining_fraction?: number;
  reset_time?: string;
}

export interface AgyQuotaGroup {
  name?: string;
  label?: string;
  title?: string;
  description?: string;
  buckets?: AgyQuotaBucket[];
}

export interface AgyAccount {
  number: number;
  id: string;
  email: string;
  alias?: string;
  active?: boolean;
  stored?: boolean;
  expired?: boolean;
  expires_at?: string;
  source?: string;
  usage_error?: string;
  groups?: AgyQuotaGroup[];
}

export interface AgyListData {
  accounts: AgyAccount[];
  current?: AgyAccount;
}

export interface AgyUsageData {
  accounts: AgyAccount[];
}

/** Accounts only: skips the plan/quota network lookup so the list paints immediately. */
/**
 * Uses a configured or bundled binary when present; otherwise downloads the
 * platform build once into supportPath (the Store forbids shipping all of them).
 */
async function ensureAgyAuth(proxy?: string): Promise<void> {
  const current = resolveAgyAuth();
  if (existsSync(current)) return;
  try {
    await ensureAgyAuthBinary(proxy);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AgyError("Could not prepare agy-auth.", message.slice(0, 220));
  }
}

export function listAccounts(): Promise<AgyListData> {
  return runAgy<AgyListData>(
    ["list", "--json", "--no-usage", "--no-sync"],
    15_000,
  );
}

export function listUsage(): Promise<AgyUsageData> {
  // A single account can take 10–15 s through a proxy, so the ceiling is
  // generous; the UI never blocks on it because the cache paints first.
  return runAgy<AgyUsageData>(["usage", "--all", "--json"], 30_000);
}

interface UsageCache {
  at: number;
  accounts: AgyAccount[];
}

function usageCachePath(): string {
  return join(environment.supportPath, "usage-cache.json");
}

export function readUsageCache(): UsageCache | undefined {
  try {
    const parsed = JSON.parse(
      readFileSync(usageCachePath(), "utf8"),
    ) as UsageCache;
    if (!Array.isArray(parsed.accounts)) return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

function writeUsageCache(accounts: AgyAccount[]): void {
  try {
    mkdirSync(environment.supportPath, { recursive: true });
    writeFileSync(
      usageCachePath(),
      JSON.stringify({ at: Date.now(), accounts } satisfies UsageCache),
      "utf8",
    );
  } catch {
    // Cache is best effort.
  }
}

/**
 * Background quota refresh: never throws, persists the result so the next open
 * shows numbers before the network answers.
 */
/** Diagnostic breadcrumb: proves what the extension host actually saw. */
function recordUsageDebug(payload: Record<string, unknown>): void {
  try {
    writeFileSync(
      join(environment.supportPath, "usage-debug.json"),
      JSON.stringify(payload, null, 2),
      "utf8",
    );
  } catch {
    // best effort
  }
}

export async function refreshUsage(): Promise<AgyAccount[]> {
  // Quota lookups talk to Google twice per account and the proxy occasionally
  // drops one; a single retry removes most of the "no quota" flashes.
  const startedAt = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await listUsage();
      const accounts = data.accounts ?? [];
      // A failed account keeps its error instead of silently reusing old numbers.
      if (accounts.some((account) => (account.groups ?? []).length > 0))
        writeUsageCache(accounts);
      recordUsageDebug({
        at: new Date().toISOString(),
        attempt,
        elapsedMs: Date.now() - startedAt,
        accounts: accounts.length,
        withGroups: accounts.filter(
          (account) => (account.groups ?? []).length > 0,
        ).length,
        binary: resolveAgyAuth(),
        agyPath: childEnvironment().AGY_AUTH_AGY_PATH ?? null,
      });
      return accounts;
    } catch (error) {
      lastError = error;
      // Only retry fast failures: a timeout already burned the budget.
      const elapsed = Date.now() - startedAt;
      recordUsageDebug({
        at: new Date().toISOString(),
        attempt,
        elapsedMs: elapsed,
        error: String(error).slice(0, 400),
      });
      if (elapsed > 8_000) break;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new AgyError("Could not read quota.");
}

export function switchAccount(
  query: string,
  relaunch = true,
): Promise<{ account?: AgyAccount }> {
  const args = ["switch", query, "--target", "all", "--json"];
  if (relaunch) args.push("--relaunch");
  return runAgy<{ account?: AgyAccount }>(args, 90_000);
}

export function addCurrentAccount(
  alias?: string,
): Promise<{ account?: AgyAccount }> {
  const args = ["add", "--json"];
  if (alias?.trim()) args.push("--alias", alias.trim());
  return runAgy<{ account?: AgyAccount }>(args, 30_000);
}

function resolveAgyBinary(): string | undefined {
  const configured = getPreferenceValues<Preferences>().agyPath?.trim();
  if (configured) return configured;
  const fromEnvironment = process.env.AGY_AUTH_AGY_PATH?.trim();
  if (fromEnvironment) return fromEnvironment;
  return findAgyBinary();
}

export interface LoginSession {
  submit(code: string): void;
  cancel(): void;
  done: Promise<{ ok: boolean; output: string }>;
}

/**
 * Starts agy-auth login without a terminal: it prints the Google URL, we show
 * it in Raycast, and the code the user pastes is written back to its stdin.
 */
export async function startLogin(
  alias: string,
  onUrl: (url: string) => void,
): Promise<LoginSession> {
  const binary = resolveAgyAuth();
  const args = ["login", "--alias", alias.trim() || "work", "--no-browser"];
  const agy = resolveAgyBinary();
  if (agy) args.push("--agy", agy);

  const proxy = await systemProxy();
  const child = spawn(binary, args, {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: childEnvironment(proxy),
  });

  let output = "";
  let urlSent = false;
  const onData = (chunk: Buffer) => {
    output += chunk.toString("utf8");
    if (urlSent) return;
    const match = output.match(/https:\/\/accounts\.google\.com\/[^\s]+/);
    if (match) {
      urlSent = true;
      onUrl(match[0]);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  // If agy-auth exits before a code is submitted, the failed stdin write can
  // raise EPIPE. The exit/error handlers above report the failure via `done`.
  child.stdin.on("error", () => {});

  const timer = setTimeout(
    () => {
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
    10 * 60 * 1000,
  );

  const done = new Promise<{ ok: boolean; output: string }>((resolve) => {
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, output: output + "\n" + error.message });
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, output });
    });
  });

  return {
    submit(code: string) {
      if (child.stdin.writable) child.stdin.write(code.trim() + "\n");
    },
    cancel() {
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
    done,
  };
}

/**
 * Opens the sign-in in a real terminal window. OAuth needs a TTY, so it cannot
 * run inside the Raycast extension host.
 */
export function launchLogin(alias: string): void {
  const binary = resolveAgyAuth();
  const args = ["login", "--alias", alias.trim() || "work"];
  const environment = childEnvironment();

  const terminal = spawn("wt.exe", ["new-tab", "--", binary, ...args], {
    detached: true,
    stdio: "ignore",
    env: environment,
    windowsHide: false,
  });
  terminal.on("error", () => {
    const fallback = spawn("cmd.exe", ["/c", "start", "", binary, ...args], {
      detached: true,
      stdio: "ignore",
      env: environment,
    });
    fallback.unref();
  });
  terminal.unref();
}

export interface LoginState {
  status: "starting" | "waiting" | "verifying" | "ok" | "error";
  url: string;
  message: string;
  expires_at?: string;
  code_sent?: boolean;
  updatedAt?: string;
}

export function loginStateDirectory(): string {
  return join(environment.supportPath, "login");
}

const ACTIVE_ATTEMPT_FILE = "active-attempt.txt";

function loginAttemptsDirectory(): string {
  return join(loginStateDirectory(), "attempts");
}

function readActiveAttemptId(): string | undefined {
  try {
    const id = readFileSync(
      join(loginStateDirectory(), ACTIVE_ATTEMPT_FILE),
      "utf8",
    ).trim();
    return /^[a-f0-9-]{36}$/i.test(id) ? id : undefined;
  } catch {
    return undefined;
  }
}

/** The directory owned by the sign-in attempt the UI is currently showing. */
function activeAttemptDirectory(): string | undefined {
  const id = readActiveAttemptId();
  return id ? join(loginAttemptsDirectory(), id) : undefined;
}

function activateAttempt(id: string): void {
  const directory = loginStateDirectory();
  mkdirSync(directory, { recursive: true });
  const target = join(directory, ACTIVE_ATTEMPT_FILE);
  const temporary = target + ".tmp";
  writeFileSync(temporary, id, "utf8");
  renameSync(temporary, target);
}

/**
 * Helpers poll this flag in their own attempt directory, stop agy-auth, and
 * exit without writing another session update.
 */
function signalLoginCancel(attemptDirectory: string): void {
  try {
    writeFileSync(join(attemptDirectory, "cancel.flag"), "cancel", "utf8");
  } catch {
    // The attempt may already have cleaned up its directory.
  }
}

function prepareLoginHelper(): string | undefined {
  const source = environment.assetsPath
    ? join(environment.assetsPath, "login-helper.ps1")
    : "";
  if (!source || !existsSync(source)) return undefined;
  try {
    const directory = join(environment.supportPath, "agy-auth");
    mkdirSync(directory, { recursive: true });
    const target = join(directory, "login-helper.ps1");
    copyFileSync(source, target);
    return target;
  } catch {
    return source;
  }
}

/**
 * Runs the sign-in in a detached helper so closing the Raycast window does not
 * kill the OAuth process. State survives in supportPath and can be resumed.
 */
function nodeRuntimeCandidates(): string[] {
  const home = homedir();
  const candidates: string[] = [];
  if (process.execPath) candidates.push(process.execPath);
  if (isWindows) {
    candidates.push(
      join(
        process.env.ProgramFiles ?? "C:\\Program Files",
        "nodejs",
        "node.exe",
      ),
    );
    candidates.push(
      join(
        process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"),
        "Programs",
        "nodejs",
        "node.exe",
      ),
    );
    candidates.push(
      join(home, "scoop", "apps", "nodejs", "current", "node.exe"),
    );
    candidates.push(
      join(home, "scoop", "apps", "nodejs-lts", "current", "node.exe"),
    );
  } else {
    candidates.push(
      "/opt/homebrew/bin/node",
      "/usr/local/bin/node",
      "/usr/bin/node",
    );
  }
  candidates.push("node");
  return candidates;
}

/** A real Node runtime is required to run the cross-platform helper. */
function resolveNodeRuntime(): string | undefined {
  for (const candidate of nodeRuntimeCandidates()) {
    try {
      const version = execFileSync(candidate, ["--version"], {
        encoding: "utf8",
        timeout: 3000,
        windowsHide: true,
      });
      if (/^v\d+\./.test(version.trim())) return candidate;
    } catch {
      // not a node binary
    }
  }
  return undefined;
}

function writeSessionError(stateDirectory: string, message: string): void {
  writeFileSync(
    join(stateDirectory, "session.json"),
    JSON.stringify({
      status: "error",
      url: "",
      message,
      updatedAt: new Date().toISOString(),
    }),
    "utf8",
  );
}

function prepareNodeHelper(): string | undefined {
  const source = environment.assetsPath
    ? join(environment.assetsPath, "login-helper.js")
    : "";
  if (!source || !existsSync(source)) return undefined;
  try {
    const directory = join(environment.supportPath, "agy-auth");
    mkdirSync(directory, { recursive: true });
    const target = join(directory, "login-helper.js");
    copyFileSync(source, target);
    return target;
  } catch {
    return source;
  }
}

export async function startLoginHelper(alias: string): Promise<void> {
  const root = loginStateDirectory();
  mkdirSync(root, { recursive: true });

  // Retire the previous attempt before publishing the new one. Its helper is
  // told to stop agy-auth, and from here on it can only write to its own
  // attempt directory, which the UI no longer reads.
  const previous = activeAttemptDirectory();
  if (previous) signalLoginCancel(previous);

  const attemptId = randomUUID();
  const stateDirectory = join(loginAttemptsDirectory(), attemptId);
  mkdirSync(stateDirectory, { recursive: true });

  const cleanAlias = alias.trim() || "work";
  writeFileSync(join(root, "alias.txt"), cleanAlias, "utf8");
  writeFileSync(
    join(stateDirectory, "session.json"),
    JSON.stringify({
      status: "starting",
      url: "",
      message: "launching the login helper",
      updatedAt: new Date().toISOString(),
    }),
    "utf8",
  );
  // Publish only after the starting state exists, so a poll never follows the
  // pointer to a missing file.
  activateAttempt(attemptId);

  try {
    const proxy = await systemProxy();
    await ensureAgyAuth(proxy);
    const binary = resolveAgyAuth();
    const agy = resolveAgyBinary();

    const node = resolveNodeRuntime();
    const nodeHelper = node ? prepareNodeHelper() : undefined;
    if (node && nodeHelper) {
      const args = [
        nodeHelper,
        "--binary",
        binary,
        "--alias",
        cleanAlias,
        "--state-dir",
        stateDirectory,
      ];
      if (agy) args.push("--agy", agy);
      const child = spawn(node, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: childEnvironment(proxy),
      });
      child.on("error", (error) => {
        try {
          writeSessionError(
            stateDirectory,
            "Could not start the login helper: " + error.message,
          );
        } catch {
          // ignore
        }
      });
      child.unref();
      return;
    }

    if (!isWindows) {
      throw new AgyError(
        "Node.js is required to sign in on macOS.",
        "Install Node.js (or use agy-auth login in Terminal) and try again.",
      );
    }

    // Legacy PowerShell fallback for Windows machines without Node.js on PATH.
    const helper = prepareLoginHelper();
    if (!helper)
      throw new AgyError(
        "login-helper.ps1 is missing from the extension assets.",
      );
    const args = [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      helper,
      "-Binary",
      binary,
      "-Alias",
      cleanAlias,
      "-StateDir",
      stateDirectory,
    ];
    if (agy) args.push("-Agy", agy);
    const powershell = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    );
    const child = spawn(powershell, args, {
      stdio: "ignore",
      windowsHide: true,
      env: childEnvironment(proxy),
    });
    child.on("error", (error) => {
      try {
        writeSessionError(
          stateDirectory,
          "Could not start the login helper: " + error.message,
        );
      } catch {
        // ignore
      }
    });
    child.unref();
  } catch (error) {
    try {
      writeSessionError(
        stateDirectory,
        error instanceof Error ? error.message : String(error),
      );
    } catch {
      // The caller still receives the original error below.
    }
    throw error;
  }
}

export function readLoginState(): LoginState | undefined {
  const directory = activeAttemptDirectory();
  if (!directory) return undefined;
  try {
    const text = readFileSync(join(directory, "session.json"), "utf8");
    return JSON.parse(text) as LoginState;
  } catch {
    return undefined;
  }
}

export function readLoginAlias(): string | undefined {
  try {
    const text = readFileSync(
      join(loginStateDirectory(), "alias.txt"),
      "utf8",
    ).trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Stops the active helper (and its agy-auth child) and detaches its state.
 * Old helpers keep writing in their own attempt directory, which is never
 * read again, so a late URL or exit cannot overwrite a newer sign-in.
 */
export function cancelLogin(): void {
  const directory = loginStateDirectory();
  const attemptDirectory = activeAttemptDirectory();
  if (attemptDirectory) signalLoginCancel(attemptDirectory);
  try {
    rmSync(join(directory, ACTIVE_ATTEMPT_FILE), { force: true });
  } catch {
    // Nothing left to cancel.
  }
}

export function submitLoginCode(code: string): void {
  const directory = activeAttemptDirectory();
  if (!directory) return;
  writeFileSync(join(directory, "code.txt"), code.trim(), "utf8");
}

export function quotaFor(account: AgyAccount, usage: AgyAccount[]): AgyAccount {
  return usage.find((entry) => entry.id === account.id) ?? account;
}

export function describeQuota(account: AgyAccount): string {
  if (account.usage_error)
    return "quota unavailable (" + account.usage_error + ")";
  const groups = account.groups ?? [];
  if (groups.length === 0) return "quota not loaded";
  return groups
    .map((group) => {
      const buckets = group.buckets ?? [];
      const fiveHour = buckets.find(
        (bucket) => bucket.window === "5h" || /5h/i.test(bucket.id ?? ""),
      );
      const weekly = buckets.find(
        (bucket) =>
          bucket.window === "weekly" || /weekly/i.test(bucket.id ?? ""),
      );
      const parts: string[] = [];
      if (typeof fiveHour?.remaining_percent === "number")
        parts.push("5h " + fiveHour.remaining_percent + "%");
      if (typeof weekly?.remaining_percent === "number")
        parts.push("wk " + weekly.remaining_percent + "%");
      const name = group.name ?? group.label ?? group.title ?? "quota";
      return name + (parts.length > 0 ? " " + parts.join(" / ") : "");
    })
    .join(" · ");
}

import { getPreferenceValues } from "@raycast/api";
import { execFile, spawn } from "child_process";
import {
  agyCachePath,
  detectSystemProxy,
  ensureAgyAuthBinary,
  findAgyBinary,
  homeDirectory,
  isWindows,
} from "./platform";
import { existsSync, statSync } from "fs";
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

export function resolveAgyAuth(): string {
  const configured = getPreferenceValues<Preferences>().agyAuthPath?.trim();
  if (configured) {
    if (isWindowsCommandScript(configured)) {
      throw new AgyError(
        "The selected agy-auth is a Windows command script, which Raycast cannot launch directly.",
        "Choose the native agy-auth.exe, or clear the agy-auth Binary preference to download the verified build.",
      );
    }
    if (!existsSync(configured) || !statSync(configured).isFile()) {
      throw new AgyError(
        "The configured agy-auth Binary does not exist or is not a file.",
        "Fix the agy-auth Binary path in preferences, or clear it to download the verified build.",
      );
    }
    return configured;
  }
  const cached = agyCachePath();
  if (cached && existsSync(cached)) return cached;
  return "agy-auth";
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) < 0x20) return true;
  }
  return false;
}

function normalizeProxy(proxy: string): string {
  const trimmed = proxy.trim();
  if (/\s/.test(trimmed) || hasControlChar(trimmed)) {
    throw new AgyError(
      "Invalid proxy URL.",
      "Remove spaces or control characters from the Proxy preference.",
    );
  }
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : "http://" + trimmed;
}

function validateCliValue(value: string, label: string): string {
  const trimmed = value.trim();
  if (hasControlChar(trimmed)) {
    throw new AgyError(`Invalid ${label}.`, "Remove control characters.");
  }
  if (trimmed.startsWith("-")) {
    throw new AgyError(
      `Invalid ${label}.`,
      `${label} cannot start with a hyphen.`,
    );
  }
  return trimmed;
}

/**
 * Raycast's extension host starts with a stripped environment: APPDATA,
 * LOCALAPPDATA and TEMP are missing, and agy-auth needs them to resolve its
 * config directory ("%AppData% is not defined"). Rebuild a usable Windows
 * environment before spawning it.
 */
function childEnvironment(proxy?: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = { ...process.env };
  const home = homeDirectory();
  if (!isWindows) {
    environment.HOME = home;
    environment.TMPDIR = process.env.TMPDIR?.trim() || "/tmp";
    const extraPaths = [
      join(home, ".local", "bin"),
      "/usr/local/bin",
      "/opt/homebrew/bin",
    ];
    const currentPath = process.env.PATH ?? "";
    environment.PATH = [...extraPaths, currentPath].filter(Boolean).join(":");
  } else {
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
  }
  // Quota and token refresh need the OAuth client that lives inside the real
  // antigravity-cli binary; without this the refresh fails and every account
  // reports "refresh_failed" with no quota groups.
  const agyBinary = resolveAgyBinary();
  if (agyBinary) environment.AGY_AUTH_AGY_PATH = agyBinary;
  if (proxy) {
    const url = normalizeProxy(proxy);
    environment.HTTPS_PROXY = url;
    environment.HTTP_PROXY = url;
    environment.ALL_PROXY = url;
  }
  return environment;
}

const SYSTEM_PROXY_TTL_MS = 5_000;
let cachedSystemProxy: { value: string | undefined; at: number } | undefined;

async function systemProxy(): Promise<string | undefined> {
  const configured = getPreferenceValues<Preferences>().proxyUrl?.trim();
  if (configured) return normalizeProxy(configured);
  if (
    cachedSystemProxy &&
    Date.now() - cachedSystemProxy.at < SYSTEM_PROXY_TTL_MS
  ) {
    return cachedSystemProxy.value;
  }
  const detected = await detectSystemProxy();
  cachedSystemProxy = { value: detected, at: Date.now() };
  return detected;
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
        if (error) {
          const maybeJson = extractJson(text);
          if (maybeJson) {
            try {
              const parsed = JSON.parse(maybeJson) as {
                error?: unknown;
                data?: unknown;
              };
              if (parsed && (parsed.error || parsed.data)) {
                resolve(text);
                return;
              }
            } catch {
              // Fall through to report the real process error.
            }
          }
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

/**
 * Uses a configured binary when present; otherwise downloads and verifies the
 * platform build once into supportPath (the Store forbids shipping all of them).
 */
async function ensureAgyAuth(proxy?: string): Promise<void> {
  const configured = getPreferenceValues<Preferences>().agyAuthPath?.trim();
  if (configured) {
    resolveAgyAuth();
    return;
  }
  try {
    await ensureAgyAuthBinary(proxy);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new AgyError("Could not prepare agy-auth.", message.slice(0, 220));
  }
}

/** Accounts only: skips the plan/quota network lookup so the list paints immediately. */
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

/**
 * Quota refresh with a single fast retry (quota lookups talk to Google twice
 * per account and proxies occasionally drop one).
 */
export async function refreshUsage(): Promise<AgyAccount[]> {
  const startedAt = Date.now();
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await listUsage();
      return data.accounts ?? [];
    } catch (error) {
      lastError = error;
      // Only retry fast failures: a timeout already burned the budget.
      const elapsed = Date.now() - startedAt;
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
  const safeQuery = validateCliValue(query, "account");
  const args = ["switch", "--target", "all", "--json"];
  if (relaunch) args.push("--relaunch");
  args.push("--", safeQuery);
  return runAgy<{ account?: AgyAccount }>(args, 90_000);
}

export function addCurrentAccount(
  alias?: string,
): Promise<{ account?: AgyAccount }> {
  const args = ["add", "--json"];
  if (alias?.trim()) {
    args.push("--alias", validateCliValue(alias, "alias"));
  }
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
  submit(code: string): boolean;
  cancel(): void;
  done: Promise<{ ok: boolean; output: string }>;
}

const MAX_LOGIN_OUTPUT = 256 * 1024;

function extractGoogleAuthUrl(text: string): string | undefined {
  const match = text.match(/https:\/\/accounts\.google\.com\/\S+(?=\s)/);
  if (!match) return undefined;
  try {
    const parsed = new URL(match[0]);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "accounts.google.com"
    ) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * Starts `agy-auth login --no-browser` in-process. The extension host owns the
 * child for the lifetime of the sign-in view: it prints the Google URL, we
 * open it with Raycast's open(), and write the pasted code back to stdin.
 */
export async function startLogin(
  alias: string,
  onUrl: (url: string) => void,
): Promise<LoginSession> {
  const safeAlias = alias.trim() ? validateCliValue(alias, "alias") : "work";
  const proxy = await systemProxy();
  await ensureAgyAuth(proxy);
  const binary = resolveAgyAuth();
  const args = ["login", "--alias", safeAlias, "--no-browser"];
  const agy = resolveAgyBinary();
  if (agy) args.push("--agy", agy);

  const child = spawn(binary, args, {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: childEnvironment(proxy),
  });

  let output = "";
  let urlSent = false;
  let finished = false;
  const onData = (chunk: Buffer) => {
    if (finished) return;
    output += chunk.toString("utf8");
    if (output.length > MAX_LOGIN_OUTPUT) {
      output = output.slice(-MAX_LOGIN_OUTPUT);
    }
    if (urlSent) return;
    // Require whitespace after the URL: a pipe read can split it mid-way.
    const validUrl = extractGoogleAuthUrl(output);
    if (validUrl) {
      urlSent = true;
      onUrl(validUrl);
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  // If agy-auth exits before a code is submitted, the failed stdin write can
  // raise EPIPE. The close/error handlers below report the failure via `done`.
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
    const finish = (result: { ok: boolean; output: string }) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(result);
    };
    child.on("error", (error) => {
      finish({ ok: false, output: output + "\n" + error.message });
    });
    // Use "close" instead of "exit" so stdout/stderr fully drain before settling.
    child.on("close", (code) => {
      finish({ ok: code === 0, output });
    });
  });

  return {
    submit(code: string): boolean {
      const trimmed = code.trim();
      if (hasControlChar(trimmed)) return false;
      if (!finished && child.stdin.writable) {
        child.stdin.write(trimmed + "\n");
        return true;
      }
      return false;
    },
    cancel() {
      if (finished) return;
      try {
        child.kill();
      } catch {
        // ignore
      }
    },
    done,
  };
}

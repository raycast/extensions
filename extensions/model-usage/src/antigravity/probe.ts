/**
 * Reads usage from the Antigravity language server running on this Mac (or PC): find its process and
 * CSRF token, find which of its loopback ports serves the Connect API, then ask it for quotas.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import * as http from "node:http";
import * as https from "node:https";
import { promisify } from "node:util";

import { isUsableUserStatusResponse } from "./parser.ts";

const run = promisify(execFile);

/** Budget for each step of the probe (ps, lsof, each API request). */
const STEP_TIMEOUT_MS = 8_000;
/** The language server is on loopback: a port that hasn't answered in this long isn't the API. */
const PORT_TEST_TIMEOUT_MS = 1500;
/** Larger than any quota reply; past it the local reply is dropped instead of buffered. */
const MAX_REPLY_BYTES = 4 * 1024 * 1024;
/** Error messages are cached unencrypted, so only the start of an error reply goes into one. */

/** Electron helpers carry pages of flags; 1 MB of `ps` output wasn't always enough. */
const PS_MAX_OUTPUT_BYTES = 8 * 1024 * 1024;
/** PowerShell's process list and netstat's socket table. */
const WINDOWS_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
/** `agy` serves the same API without a --csrf_token flag and accepts any token. */
const CLI_PLACEHOLDER_TOKEN = "cli-dummy-token";

// ---- Types and errors ----

/** The language server couldn't be found or reached. */
type DiscoveryFailure = "not_running" | "missing_csrf" | "port_detection_failed";
export type ProbeErrorCode = DiscoveryFailure | "network_error" | "api_error" | "parse_error";

export class AntigravityProbeError extends Error {
  override name = "AntigravityProbeError";
  readonly code: ProbeErrorCode;

  constructor(kind: ProbeErrorCode, message: string) {
    super(message);
    this.code = kind;
  }
}

export type DetectedProcessInfo = { pid: number; csrfToken: string; extensionPort: number | null; command: string };
/** The server to use (null when none qualifies), and whether any Antigravity server process was seen. */
export type ParseProcessInfoResult = { processInfo: DetectedProcessInfo | null; sawAntigravityProcess: boolean };
type MaybeText = string | null;
type WindowsProcessRecord = {
  ProcessId?: number;
  Name?: MaybeText;
  ExecutablePath?: MaybeText;
  CommandLine?: MaybeText;
};

type RpcMethod = "GetUserStatus" | "GetCommandModelConfigs" | "RetrieveUserQuotaSummary" | "GetUnleashData";
export type AntigravityProbeSource = Extract<RpcMethod, "GetUserStatus" | "GetCommandModelConfigs">;
/** What the server answered; only GetUserStatus comes with a quota summary (null when the server has none). */
export type AntigravityProbeResult =
  | { source: "GetUserStatus"; payload: unknown; quotaSummaryPayload?: unknown }
  | { source: "GetCommandModelConfigs"; payload: unknown; quotaSummaryPayload?: undefined };

export type RequestPayload = { path: string; body: Record<string, unknown> };
/** Where to send requests: HTTPS on the API port; HTTP on the extension port, then the API port. */
export type RequestContext = { httpsPort: number; httpPort: number | null; csrfToken: string; timeoutMs: number };
type Scheme = "http" | "https";
type SendRequestOptions = Pick<RequestContext, "csrfToken" | "timeoutMs"> & {
  scheme: Scheme;
  port: number;
  payload: RequestPayload;
};
type RequestSender = (call: SendRequestOptions) => Promise<unknown>;

function rpcPath(method: RpcMethod): string {
  return `/exa.language_server_pb.LanguageServerService/${method}`;
}

// ---- Finding the language server process ----

/** One process as seen by ps or PowerShell. `text` is everything known about it, lower-cased, for matching. */
type Sighting = { pid: number; command: string; text: string };

/** The executable a command line runs: its leading quoted path, or its first word. Never an argument. */
function executableOf(command: string): string {
  const text = command.trim();
  const quoted = /^["']([^"']+)["']/.exec(text);
  return quoted ? quoted[1] : (text.split(/\s+/, 1)[0] ?? "");
}

/** The executable is `agy` itself, not something that mentions agy in its arguments. */
function runsAgy(text: string): boolean {
  const name = executableOf(text).split(/[\\/]/).pop();
  return name === "agy" || name === "agy.exe";
}

/** Antigravity 2.7+ calls the binary plain `language_server`; older builds and Windows add a suffix. */
function looksLikeLanguageServer(text: string): boolean {
  return text.includes("language_server") || runsAgy(text);
}

/** The desktop app's language server, which always has a real --csrf_token. */
function belongsToApp(text: string): boolean {
  const appDataDir = text.includes("--app_data_dir") && text.includes("antigravity");
  return appDataDir || text.includes("/antigravity/") || text.includes("\\antigravity\\");
}

/**
 * The CLI's server: `agy` itself, or a language server installed under an antigravity-cli folder. Only the
 * executable counts, so a helper like `git` working inside `~/.gemini/antigravity-cli/scratch` (which
 * holds no listening socket) isn't mistaken for the server.
 */
function belongsToCli(text: string): boolean {
  const executable = executableOf(text);
  return runsAgy(text) || executable.includes("/antigravity-cli/") || executable.includes("\\antigravity-cli\\");
}

function flagValue(command: string, flag: RegExp): string | null {
  return flag.exec(command)?.[1] ?? null;
}

const CSRF_TOKEN_FLAG = /--csrf_token[=\s]+(\S+)/i;
const EXTENSION_PORT_FLAG = /--extension_server_port[=\s]+(\S+)/i;

/** The server a sighting offers; null when it is the app's but has no CSRF token to call it with. */
function serverFrom(sighting: Sighting): { fromApp: boolean; info: DetectedProcessInfo } | null {
  const fromApp = belongsToApp(sighting.text);
  const csrfToken =
    flagValue(sighting.command, CSRF_TOKEN_FLAG) ?? (belongsToCli(sighting.text) ? CLI_PLACEHOLDER_TOKEN : null);
  if (!csrfToken) return null;
  const port = Number(flagValue(sighting.command, EXTENSION_PORT_FLAG) ?? NaN);
  const extensionPort = Number.isInteger(port) ? port : null;
  return { fromApp, info: { pid: sighting.pid, csrfToken, extensionPort, command: sighting.command } };
}

/** The first app server, else the first CLI server. */
function chooseServer(sightings: Sighting[]): ParseProcessInfoResult {
  const antigravity = sightings.filter(
    ({ text }) => looksLikeLanguageServer(text) && (belongsToApp(text) || belongsToCli(text)),
  );
  const servers = antigravity.flatMap((sighting) => serverFrom(sighting) ?? []);
  const chosen = servers.find((server) => server.fromApp) ?? servers[0];
  return { processInfo: chosen?.info ?? null, sawAntigravityProcess: antigravity.length > 0 };
}

/** `ps -o pid=,command=` output: one "pid command…" per line. */
export function parseProcessInfoFromPsOutput(psOutput: string): ParseProcessInfoResult {
  const sightings = psOutput.split("\n").flatMap((line): Sighting[] => {
    const fields = /^(\d+)\s+(.*)$/.exec(line.trim());
    if (!fields) return [];
    return [{ pid: Number(fields[1]), command: fields[2], text: fields[2].toLowerCase() }];
  });
  return chooseServer(sightings);
}

export function parseWindowsProcessListJson(stdout: string): WindowsProcessRecord[] {
  const json = stdout.trim();
  if (json === "") return [];
  // ConvertTo-Json writes a lone object, not an array, when one process matched.
  const decoded: unknown = JSON.parse(json);
  const records = Array.isArray(decoded) ? decoded : [decoded];
  return records.filter((record): record is WindowsProcessRecord => typeof record === "object" && record !== null);
}

export function parseProcessInfoFromWindowsProcessList(records: WindowsProcessRecord[]): ParseProcessInfoResult {
  const sightings = records.flatMap((record): Sighting[] => {
    const pid = record.ProcessId;
    if (typeof pid !== "number" || !Number.isInteger(pid)) return [];
    const known = [record.Name, record.ExecutablePath, record.CommandLine].filter(
      (part): part is string => typeof part === "string" && part !== "",
    );
    const command = record.CommandLine?.trim() || record.ExecutablePath?.trim() || record.Name?.trim() || "";
    return [{ pid, command, text: known.join(" ").toLowerCase() }];
  });
  return chooseServer(sightings);
}

/** Only this user's processes (the language server runs as them), with or without a terminal. */
export function psArguments(uid: number | undefined): string[] {
  const whose = uid === undefined ? ["-ax"] : ["-x", "-U", `${uid}`];
  return [...whose, "-o", "pid=,command="];
}

const WINDOWS_PROCESS_FILTER = [
  "$_.Name -like 'language_server*'",
  "$_.Name -like 'agy*'",
  "$_.CommandLine -match 'language_server|antigravity|antigravity-cli|(^|[\\\\/\\s])agy(\\.exe)?($|\\s)|csrf_token'",
].join(" -or ");
const WINDOWS_PIPELINE = [
  "Get-CimInstance Win32_Process",
  `Where-Object { ${WINDOWS_PROCESS_FILTER} }`,
  "Select-Object ProcessId,Name,ExecutablePath,CommandLine",
  "ConvertTo-Json -Compress",
].join(" | ");
const WINDOWS_PROCESS_QUERY = `$ErrorActionPreference='Stop'; ${WINDOWS_PIPELINE}`;

function onWindows(): boolean {
  return process.platform === "win32";
}

async function listProcesses(timeoutMs: number): Promise<ParseProcessInfoResult> {
  if (onWindows()) {
    const args = ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_PROCESS_QUERY];
    const { stdout } = await run("powershell.exe", args, {
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: WINDOWS_MAX_OUTPUT_BYTES,
    });
    const records = parseWindowsProcessListJson(stdout);
    return parseProcessInfoFromWindowsProcessList(records);
  }
  const options = { timeout: timeoutMs, maxBuffer: PS_MAX_OUTPUT_BYTES };
  const listing = await run("/bin/ps", psArguments(process.getuid?.()), options);
  return parseProcessInfoFromPsOutput(listing.stdout);
}

/** The running language server, or a probe error saying why there's none to use. */
export async function detectProcessInfo(stepTimeoutMs = STEP_TIMEOUT_MS): Promise<DetectedProcessInfo> {
  let found: ParseProcessInfoResult;
  try {
    found = await listProcesses(stepTimeoutMs);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "ps command failed";
    throw new AntigravityProbeError("network_error", detail);
  }
  if (found.processInfo) return found.processInfo;
  const [code, message]: [ProbeErrorCode, string] = found.sawAntigravityProcess
    ? ["missing_csrf", "Antigravity CSRF token not found"]
    : ["not_running", "Antigravity language server not detected"];
  throw new AntigravityProbeError(code, message);
}

// ---- Finding its listening ports ----

function sortedUnique(ports: Iterable<number>): number[] {
  return [...new Set(ports)].sort((a, b) => a - b);
}

/** Ports from `lsof -iTCP -sTCP:LISTEN` output. */
export function parseListeningPorts(lsofOutput: string): number[] {
  const found = [...lsofOutput.matchAll(/:(\d+)\s+\(LISTEN\)/g)].map((match) => Number(match[1]));
  return sortedUnique(found.filter(Number.isInteger));
}

/** The port after the last colon of an address such as `127.0.0.1:6463` or `[::1]:7768`. */
function portOfAddress(address: string): number | null {
  const colon = address.lastIndexOf(":");
  const port = colon < 0 ? NaN : Number(address.slice(colon + 1));
  return Number.isInteger(port) ? port : null;
}

/** Ports `pid` listens on, from `netstat -ano -p tcp` output (Proto, Local, Foreign, State, PID). */
export function parseListeningPortsFromNetstatOutput(netstatOutput: string, pid: number): number[] {
  const found: number[] = [];
  for (const line of netstatOutput.split("\n")) {
    const columns = line.trim().split(/\s+/);
    if (columns.length < 5 || columns[0].toUpperCase() !== "TCP") continue;
    const [state, owner] = columns.slice(-2);
    if (state.toUpperCase() !== "LISTENING" || Number(owner) !== pid) continue;
    const port = portOfAddress(columns[1]);
    if (port !== null) found.push(port);
  }
  return sortedUnique(found);
}

async function portsFromSystem(pid: number, timeoutMs: number): Promise<number[]> {
  if (onWindows()) {
    const options = { timeout: timeoutMs, windowsHide: true, maxBuffer: WINDOWS_MAX_OUTPUT_BYTES };
    const { stdout } = await run("netstat.exe", ["-ano", "-p", "tcp"], options);
    return parseListeningPortsFromNetstatOutput(stdout, pid);
  }
  const lsof = ["/usr/sbin/lsof", "/usr/bin/lsof"].find((candidate) => existsSync(candidate));
  if (!lsof) throw new AntigravityProbeError("port_detection_failed", "lsof not available");
  const args = ["-nP", "-iTCP", "-sTCP:LISTEN", "-a", "-p", `${pid}`];
  const { stdout } = await run(lsof, args, { timeout: timeoutMs, maxBuffer: 1024 * 1024 });
  return parseListeningPorts(stdout);
}

export async function detectListeningPorts(pid: number, stepTimeoutMs = STEP_TIMEOUT_MS): Promise<number[]> {
  let ports: number[];
  try {
    ports = await portsFromSystem(pid, stepTimeoutMs);
  } catch (error) {
    if (error instanceof AntigravityProbeError) throw error;
    const detail = error instanceof Error ? error.message : "failed to inspect listening ports";
    throw new AntigravityProbeError("port_detection_failed", detail);
  }
  if (ports.length === 0) throw new AntigravityProbeError("port_detection_failed", "no listening ports found");
  return ports;
}

// ---- Talking to the local API ----

/** A finished reply as JSON, or the probe error it amounts to. */
function readReply(status: number | undefined, text: string): unknown {
  if (status !== 200) {
    // The message is cached unencrypted. A response body may echo request headers.
    throw new AntigravityProbeError("api_error", `HTTP ${status ?? "unknown"}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AntigravityProbeError("parse_error", "Invalid JSON from local Antigravity API");
  }
}

/** One Connect call on loopback. Certificates aren't checked: the server's is self-signed. */
async function callLanguageServer(options: SendRequestOptions): Promise<unknown> {
  const { scheme, port, payload, csrfToken, timeoutMs } = options;
  const body = JSON.stringify(payload.body);
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise((resolve, reject) => {
      const request = (scheme === "https" ? https : http).request({
        host: "127.0.0.1",
        port,
        path: payload.path,
        method: "POST",
        timeout: timeoutMs,
        rejectUnauthorized: false,
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          "Connect-Protocol-Version": "1",
          "X-Codeium-Csrf-Token": csrfToken,
        },
      });
      const abandon = (): void => {
        reject(new AntigravityProbeError("network_error", "Antigravity request timed out"));
        request.destroy();
      };
      // `timeout` only notices an idle socket, and writing the request restarts it; the deadline caps the whole call.
      request.on("timeout", abandon);
      deadline = setTimeout(abandon, timeoutMs);
      request.on("error", (error) => {
        reject(
          error instanceof AntigravityProbeError ? error : new AntigravityProbeError("network_error", error.message),
        );
      });
      request.on("response", (response) => {
        const interrupted = () =>
          reject(
            new AntigravityProbeError("network_error", "Antigravity closed the connection before the reply finished."),
          );
        response.once("error", interrupted);
        response.once("aborted", interrupted);
        response.once("close", () => {
          if (!response.complete) interrupted();
        });
        const received: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_REPLY_BYTES) received.push(chunk);
          else {
            reject(new AntigravityProbeError("parse_error", "Reply from local Antigravity API was too large"));
            request.destroy();
          }
        });
        response.on("end", () => {
          try {
            resolve(readReply(response.statusCode, Buffer.concat(received).toString("utf-8")));
          } catch (error) {
            reject(error);
          }
        });
      });
      request.end(body);
    });
  } finally {
    clearTimeout(deadline);
  }
}

/** Tries HTTPS on the API port, then HTTP on the extension port and the API port. Throws the last failure. */
export async function requestWithFallback(
  request: RequestPayload,
  target: RequestContext,
  send: RequestSender = callLanguageServer,
): Promise<unknown> {
  const { httpsPort, httpPort, csrfToken, timeoutMs } = target;
  const httpPorts = [...new Set([httpPort ?? httpsPort, httpsPort])];
  const attempts: { scheme: Scheme; port: number }[] = [
    { scheme: "https", port: httpsPort },
    ...httpPorts.map((port) => ({ scheme: "http" as const, port })),
  ];
  let lastFailure: unknown;
  for (const { scheme, port } of attempts) {
    try {
      return await send({ scheme, port, payload: request, csrfToken, timeoutMs });
    } catch (error) {
      lastFailure = error;
    }
  }
  throw lastFailure;
}

// ---- Choosing the API port ----

/**
 * Tests every port at once but keeps list order: the first port that passes once every earlier one
 * has failed. Null when none pass.
 */
export async function firstPassingPort(
  ports: number[],
  passes: (port: number) => Promise<boolean>,
): Promise<number | null> {
  const verdicts = ports.map((port) => passes(port).catch(() => false));
  for (let index = 0; index < ports.length; index += 1) {
    if (await verdicts[index]) return ports[index];
  }
  return null;
}

type PortTest = (port: number, csrfToken: string, timeoutMs: number) => Promise<boolean>;

/** True when HTTPS or HTTP passes; both are tried together. */
async function overEitherScheme(test: (scheme: Scheme) => Promise<boolean>): Promise<boolean> {
  const schemes: Scheme[] = ["https", "http"];
  const results = await Promise.all(schemes.map((scheme) => test(scheme).catch(() => false)));
  return results.includes(true);
}

const IDE_METADATA = {
  metadata: { ideName: "antigravity", extensionName: "antigravity", ideVersion: "unknown", locale: "en" },
};

/** The feature-flag context GetUnleashData expects: who is asking, and for which model. */
function unleashContext(): Record<string, unknown> {
  const client = { ide: "antigravity", ideVersion: "unknown", extensionVersion: "unknown", devMode: "false" };
  const install = { installationId: "raycast-model-usage", os: onWindows() ? "windows" : "macos" };
  const request = { language: "UNSPECIFIED", requestedModelId: "MODEL_UNSPECIFIED", hasAnthropicModelAccess: "true" };
  return { context: { properties: { ...client, ...install, ...request } } };
}

/** Any answer to GetUnleashData: how the API port was recognised before Antigravity 2.37. */
const answersUnleash: PortTest = (port, csrfToken, timeoutMs) =>
  overEitherScheme(async (scheme) => {
    const payload = { path: rpcPath("GetUnleashData"), body: unleashContext() };
    await callLanguageServer({ scheme, port, payload, csrfToken, timeoutMs });
    return true;
  });

/** A GetUserStatus reply the quota parser can read: Antigravity 2.37 dropped GetUnleashData. */
const servesUserStatus: PortTest = (port, csrfToken, timeoutMs) =>
  overEitherScheme(async (scheme) => {
    const payload = { path: rpcPath("GetUserStatus"), body: IDE_METADATA };
    return isUsableUserStatusResponse(await callLanguageServer({ scheme, port, payload, csrfToken, timeoutMs }));
  });

/**
 * The port serving the Connect API. A port answering GetUnleashData wins wherever it is in the list; only
 * when none does is a port with a usable GetUserStatus reply taken.
 */
export async function findWorkingPort(
  ports: number[],
  csrfToken: string,
  perPortMs = PORT_TEST_TIMEOUT_MS,
): Promise<number> {
  for (const test of [answersUnleash, servesUserStatus]) {
    const port = await firstPassingPort(ports, (candidate) => test(candidate, csrfToken, perPortMs));
    if (port !== null) return port;
  }
  throw new AntigravityProbeError("port_detection_failed", "no working API port found");
}

// ---- The whole probe ----

/**
 * Quotas from the running language server: GetUserStatus plus RetrieveUserQuotaSummary (missing on older
 * servers), or GetCommandModelConfigs when asked for it or when GetUserStatus fails.
 */
export async function fetchAntigravityRawStatus(
  wanted: AntigravityProbeSource = "GetUserStatus",
  stepTimeoutMs = STEP_TIMEOUT_MS,
): Promise<AntigravityProbeResult> {
  const server = await detectProcessInfo(stepTimeoutMs);
  const ports = await detectListeningPorts(server.pid, stepTimeoutMs);
  const apiPort = await findWorkingPort(ports, server.csrfToken, Math.min(stepTimeoutMs, PORT_TEST_TIMEOUT_MS));
  const target: RequestContext = {
    httpsPort: apiPort,
    httpPort: server.extensionPort ?? apiPort,
    csrfToken: server.csrfToken,
    timeoutMs: stepTimeoutMs,
  };
  const ask = (method: RpcMethod): Promise<unknown> =>
    requestWithFallback({ path: rpcPath(method), body: IDE_METADATA }, target);
  const modelConfigs = (): Promise<AntigravityProbeResult> =>
    ask("GetCommandModelConfigs").then((payload) => ({ source: "GetCommandModelConfigs", payload }));

  if (wanted === "GetCommandModelConfigs") return modelConfigs();
  let status: unknown;
  try {
    status = await ask("GetUserStatus");
  } catch {
    return modelConfigs();
  }
  const quotaSummaryPayload = await ask("RetrieveUserQuotaSummary").catch(() => null);
  return { source: "GetUserStatus", payload: status, quotaSummaryPayload };
}

import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { getPreferenceValues } from "@raycast/api";
import { parseSearchMaxResults, parseTcpPort } from "./format";
import type {
  CommandResult,
  ConnectionSummary,
  ExtensionPreferences,
  IgnoredUpdateInfo,
  InstalledSnapshot,
  IpcAppInfo,
  IpcEndpointRegistration,
  IpcStatus,
  ManagerInfo,
  ManagerMaintenanceInfo,
  ManagersSourcesSnapshot,
  OperationHistoryEntry,
  OperationInfo,
  OperationOutputResult,
  OperationsSnapshot,
  PackageBulkOperationResult,
  PackageDetailsInfo,
  PackageOperationOptions,
  PackageOperationResult,
  PackageRecord,
  ResolvedConnection,
  SourceInfo,
  TransportKind,
  TransportModePreference,
  UpdatesSnapshot,
} from "./types";

const DEFAULT_PIPE_NAME = "UniGetUI.IPC";
const DEFAULT_TCP_PORT = 7058;
const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
const PROBE_TIMEOUT_MS = 2_500;
const REQUEST_TIMEOUT_MS = 30_000;
const SEARCH_TIMEOUT_MS = 45_000;

const PRE_DELIVERY_CODES = new Set([
  "ECONNREFUSED",
  "ENOENT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EADDRNOTAVAIL",
]);

export type UniGetUIErrorKind = "not-running" | "auth" | "timeout" | "http" | "invalid-response";

export class UniGetUIConnectionError extends Error {
  readonly kind: UniGetUIErrorKind;
  readonly statusCode?: number;
  readonly preDelivery: boolean;

  constructor(
    kind: UniGetUIErrorKind,
    message: string,
    options?: { statusCode?: number; preDelivery?: boolean; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "UniGetUIConnectionError";
    this.kind = kind;
    this.statusCode = options?.statusCode;
    this.preDelivery = Boolean(options?.preDelivery);
  }
}

export class UniGetUILegacyUnsupportedError extends Error {
  readonly feature: string;

  constructor(feature: string) {
    super(
      `${feature} requires UniGetUI 2026.3 or newer with the local IPC API (/uniget/v1). Your running UniGetUI is using the legacy Widgets API, which only supports Software Updates.`,
    );
    this.name = "UniGetUILegacyUnsupportedError";
    this.feature = feature;
  }
}

export function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error && signal.reason.name === "AbortError") {
    return signal.reason;
  }
  const error = new Error("The operation was aborted.");
  error.name = "AbortError";
  return error;
}

export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

export function normalizeTransportKind(raw: number | string | undefined | null): TransportKind {
  if (typeof raw === "number") {
    return raw === 0 ? "tcp" : "named-pipe";
  }
  const normalized = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (normalized === "tcp" || normalized === "0") {
    return "tcp";
  }
  return "named-pipe";
}

export function resolvePipeSocketPath(
  pipeName: string | undefined | null,
  platform: NodeJS.Platform = process.platform,
): string {
  const raw = (pipeName ?? "").trim();
  if (platform === "win32") {
    let candidate = raw;
    if (candidate.toLowerCase().startsWith("\\\\.\\pipe\\")) {
      candidate = candidate.slice("\\\\.\\pipe\\".length);
    }
    if (!candidate || candidate.includes("\\") || candidate.includes("/")) {
      candidate = DEFAULT_PIPE_NAME;
    }
    return `\\\\.\\pipe\\${candidate}`;
  }

  const candidate = raw || DEFAULT_PIPE_NAME;
  if (candidate.startsWith("/")) {
    return candidate;
  }
  return path.posix.join("/tmp", candidate);
}

export function orderRegistrations(registrations: IpcEndpointRegistration[]): IpcEndpointRegistration[] {
  return [...registrations].sort((a, b) => {
    const aHeadless = a.sessionKind === "headless" ? 1 : 0;
    const bHeadless = b.sessionKind === "headless" ? 1 : 0;
    if (aHeadless !== bHeadless) {
      return bHeadless - aHeadless;
    }
    const aTime = Date.parse(a.persistedAtUtc || "") || 0;
    const bTime = Date.parse(b.persistedAtUtc || "") || 0;
    if (aTime !== bTime) {
      return bTime - aTime;
    }
    return (a.sessionId || "").localeCompare(b.sessionId || "");
  });
}

export function parseLegacyUpdatesPayload(raw: string): PackageRecord[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const records: PackageRecord[] = [];
  for (const chunk of trimmed.split("&&")) {
    const line = chunk.trim();
    if (!line) continue;
    const parts = line.split("|");
    if (parts.length < 6) continue;
    const [name, id, version, newVersion, source, manager] = parts;
    if (!id?.trim()) continue;
    records.push({
      name: (name || id).trim(),
      id: id.trim(),
      version: (version || "").trim(),
      newVersion: (newVersion || "").trim(),
      source: (source || "").trim(),
      manager: (manager || "").trim(),
      reportedScope: null,
      isUpgradable: true,
      systemRestartPending: false,
    });
  }
  return records;
}

export function toConnectionSummary(conn: ResolvedConnection): ConnectionSummary {
  return {
    protocol: conn.protocol,
    transport: conn.transport,
    endpointLabel: conn.endpointLabel,
    version: conn.version,
    buildNumber: conn.buildNumber,
    sessionKind: conn.sessionKind,
  };
}

export interface ClientRuntimeConfig {
  transportMode: TransportModePreference;
  tcpPort: number;
  namedPipeName: string;
  configDirectory: string;
  searchMaxResults: number;
}

export function readClientConfig(): ClientRuntimeConfig {
  const prefs = getPreferenceValues<ExtensionPreferences>();
  const rawMode = (prefs.transportMode || "auto").trim().toLowerCase();
  const transportMode: TransportModePreference =
    rawMode === "named-pipe" || rawMode === "tcp" || rawMode === "legacy" ? rawMode : "auto";

  return {
    transportMode,
    tcpPort: parseTcpPort(prefs.tcpPort || process.env.UNIGETUI_IPC_API_PORT, DEFAULT_TCP_PORT),
    namedPipeName: (prefs.namedPipeName || process.env.UNIGETUI_IPC_API_PIPE_NAME || "").trim(),
    configDirectory: (prefs.configDirectory || "").trim(),
    searchMaxResults: parseSearchMaxResults(prefs.searchMaxResults, 50),
  };
}

export function getConfigFingerprint(config: ClientRuntimeConfig): string {
  return JSON.stringify([config.transportMode, config.tcpPort, config.namedPipeName, config.configDirectory]);
}

export function resolveConfigDirectories(
  customConfigDir?: string,
  platform: NodeJS.Platform = process.platform,
): string[] {
  const dirs: string[] = [];
  const add = (dir: string | undefined) => {
    if (!dir) return;
    const normalized = path.resolve(dir);
    if (!dirs.includes(normalized)) {
      dirs.push(normalized);
    }
  };

  if (customConfigDir && customConfigDir.trim().length > 0) {
    const trimmed = customConfigDir.trim();
    add(trimmed);
    add(path.join(trimmed, "Configuration"));
  }

  const home = os.homedir();
  if (platform === "win32") {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    add(path.join(localAppData, "UniGetUI", "Configuration"));
    add(path.join(localAppData, "UniGetUI"));
  } else {
    if (process.env.XDG_DATA_HOME) {
      add(path.join(process.env.XDG_DATA_HOME, "UniGetUI", "Configuration"));
    }
    add(path.join(home, ".local", "share", "UniGetUI", "Configuration"));
    add(path.join(home, "Library", "Application Support", "UniGetUI", "Configuration"));
    add(path.join(home, ".config", "UniGetUI", "Configuration"));
  }

  return dirs;
}

function loadPersistedRegistrations(configDirs: string[]): IpcEndpointRegistration[] {
  const found: IpcEndpointRegistration[] = [];
  const seenIds = new Set<string>();

  for (const dir of configDirs) {
    const endpointDir = path.join(dir, "IpcApiEndpoints");
    let entries: string[];
    try {
      entries = fs.readdirSync(endpointDir);
    } catch {
      continue;
    }

    for (const file of entries) {
      if (!file.toLowerCase().endsWith(".json")) continue;
      try {
        const raw = fs.readFileSync(path.join(endpointDir, file), "utf8");
        const parsed = JSON.parse(raw) as Partial<IpcEndpointRegistration>;
        if (!parsed || typeof parsed !== "object") continue;
        const sessionId = typeof parsed.sessionId === "string" ? parsed.sessionId : file;
        if (seenIds.has(sessionId)) continue;
        seenIds.add(sessionId);
        found.push({
          sessionId,
          sessionKind: typeof parsed.sessionKind === "string" ? parsed.sessionKind : "gui",
          token: typeof parsed.token === "string" ? parsed.token.trim() : "",
          processId: typeof parsed.processId === "number" ? parsed.processId : 0,
          persistedAtUtc: typeof parsed.persistedAtUtc === "string" ? parsed.persistedAtUtc : "",
          transport: parsed.transport ?? 1,
          tcpPort: typeof parsed.tcpPort === "number" && parsed.tcpPort > 0 ? parsed.tcpPort : DEFAULT_TCP_PORT,
          namedPipeName: typeof parsed.namedPipeName === "string" ? parsed.namedPipeName : DEFAULT_PIPE_NAME,
        });
      } catch {
        // Ignore malformed or concurrently rotated registration files
      }
    }
  }

  return orderRegistrations(found);
}

function loadLegacySessionToken(configDirs: string[]): string {
  for (const dir of configDirs) {
    const tokenPath = path.join(dir, "CurrentSessionToken");
    try {
      const token = fs.readFileSync(tokenPath, "utf8").trim();
      if (token.length > 0) {
        return token;
      }
    } catch {
      // Try next directory
    }
  }
  return "";
}

interface LocalHttpOptions {
  socketPath?: string;
  host?: string;
  port?: number;
  method: "GET" | "POST";
  requestPath: string;
  jsonBody?: unknown;
  timeoutMs: number;
  signal?: AbortSignal;
}

interface LocalHttpResponse {
  statusCode: number;
  body: string;
}

function localHttpRequest(options: LocalHttpOptions): Promise<LocalHttpResponse> {
  if (options.signal?.aborted) {
    return Promise.reject(createAbortError(options.signal));
  }

  return new Promise<LocalHttpResponse>((resolve, reject) => {
    let settled = false;
    let socketConnected = false;
    let activeResponse: http.IncomingMessage | null = null;

    const payload = options.jsonBody !== undefined ? JSON.stringify(options.jsonBody) : undefined;
    const headers: http.OutgoingHttpHeaders = {
      Host: "localhost",
      Connection: "close",
      Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
    };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json; charset=utf-8";
      headers["Content-Length"] = Buffer.byteLength(payload, "utf8");
    }

    const reqOptions: http.RequestOptions = {
      method: options.method,
      path: options.requestPath,
      headers,
      agent: false,
      ...(options.socketPath
        ? { socketPath: options.socketPath }
        : { host: options.host || "127.0.0.1", port: options.port || DEFAULT_TCP_PORT }),
    };

    const cleanup = () => {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener("abort", onAbort);
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const succeed = (result: LocalHttpResponse) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const req = http.request(reqOptions, (res) => {
      activeResponse = res;
      socketConnected = true;
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on("data", (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf8");
        totalBytes += buf.length;
        if (totalBytes > MAX_RESPONSE_BYTES) {
          res.destroy();
          fail(
            new UniGetUIConnectionError(
              "invalid-response",
              "UniGetUI returned a response larger than the 16 MiB safety limit.",
            ),
          );
          return;
        }
        chunks.push(buf);
      });

      res.on("end", () => {
        succeed({
          statusCode: res.statusCode ?? 0,
          body: Buffer.concat(chunks).toString("utf8"),
        });
      });

      res.on("close", () => {
        if (!settled && !res.complete) {
          fail(
            new UniGetUIConnectionError("http", "Connection to UniGetUI closed before the response completed.", {
              preDelivery: false,
            }),
          );
        }
      });

      res.on("error", (err) => {
        fail(
          new UniGetUIConnectionError("http", `Error reading response from UniGetUI: ${err.message}`, {
            preDelivery: false,
            cause: err,
          }),
        );
      });
    });

    req.on("socket", (socket) => {
      if (!socket.connecting) {
        socketConnected = true;
      } else {
        socket.once("connect", () => {
          socketConnected = true;
        });
      }
    });

    req.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      const code = err.code ?? "";
      const isPreDelivery = !socketConnected && PRE_DELIVERY_CODES.has(code);
      fail(
        new UniGetUIConnectionError(
          isPreDelivery ? "not-running" : "http",
          isPreDelivery
            ? "Could not connect to UniGetUI. Make sure UniGetUI is running with its local API enabled."
            : `UniGetUI request failed: ${err.message}`,
          { preDelivery: isPreDelivery, cause: err },
        ),
      );
    });

    const timer = setTimeout(() => {
      req.destroy();
      activeResponse?.destroy();
      fail(
        new UniGetUIConnectionError(
          "timeout",
          `UniGetUI did not respond within ${Math.round(options.timeoutMs / 1000)}s.`,
          {
            preDelivery: false,
          },
        ),
      );
    }, options.timeoutMs);

    const onAbort = () => {
      req.destroy();
      activeResponse?.destroy();
      fail(createAbortError(options.signal));
    };

    if (options.signal) {
      options.signal.addEventListener("abort", onAbort, { once: true });
    }

    if (payload !== undefined) {
      req.write(payload);
    }
    req.end();
  });
}

function buildPathWithQuery(
  basePath: string,
  params?: Record<string, string | number | boolean | undefined | null>,
  token?: string,
): string {
  const query = new URLSearchParams();
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value === undefined || value === null || value === "") continue;
      query.set(key, String(value));
    }
  }
  if (token) {
    query.set("token", token);
  }
  const qs = query.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

async function probeIpcCandidate(
  transport: TransportKind,
  socketPath: string | undefined,
  port: number,
  token: string,
  sessionKind?: string,
): Promise<ResolvedConnection | null> {
  try {
    const res = await localHttpRequest({
      ...(transport === "named-pipe" ? { socketPath } : { host: "127.0.0.1", port }),
      method: "GET",
      requestPath: "/uniget/v1/status",
      timeoutMs: PROBE_TIMEOUT_MS,
    });
    if (res.statusCode !== 200) return null;
    const status = JSON.parse(res.body) as Partial<IpcStatus>;
    if (!status || status.running === false) return null;

    return {
      protocol: "ipc-v1",
      transport,
      socketPath: transport === "named-pipe" ? socketPath : undefined,
      host: transport === "tcp" ? "127.0.0.1" : undefined,
      port: transport === "tcp" ? port : undefined,
      endpointLabel: transport === "named-pipe" ? status.namedPipeName || DEFAULT_PIPE_NAME : `127.0.0.1:${port}`,
      version: typeof status.version === "string" ? status.version : "",
      buildNumber: typeof status.buildNumber === "number" ? status.buildNumber : undefined,
      sessionKind,
      token,
    };
  } catch {
    return null;
  }
}

async function probeLegacyWidgets(port: number, configDirs: string[]): Promise<ResolvedConnection | null> {
  try {
    const runningRes = await localHttpRequest({
      host: "127.0.0.1",
      port,
      method: "GET",
      requestPath: "/is-running",
      timeoutMs: PROBE_TIMEOUT_MS,
    });
    if (runningRes.statusCode !== 200) return null;

    const token = loadLegacySessionToken(configDirs);
    let buildNumber: number | undefined;

    if (token) {
      const verRes = await localHttpRequest({
        host: "127.0.0.1",
        port,
        method: "GET",
        requestPath: buildPathWithQuery("/widgets/v1/get_wingetui_version", undefined, token),
        timeoutMs: PROBE_TIMEOUT_MS,
      });
      if (verRes.statusCode === 200) {
        const parsedBuild = Number.parseInt(verRes.body.trim(), 10);
        if (Number.isFinite(parsedBuild)) {
          buildNumber = parsedBuild;
        }
      }
    }

    return {
      protocol: "legacy-widgets",
      transport: "tcp",
      host: "127.0.0.1",
      port,
      endpointLabel: `127.0.0.1:${port}`,
      version: buildNumber ? `Legacy build ${buildNumber}` : "Legacy",
      buildNumber,
      token,
    };
  } catch {
    return null;
  }
}

async function discoverConnection(config: ClientRuntimeConfig): Promise<ResolvedConnection> {
  const configDirs = resolveConfigDirectories(config.configDirectory);
  const registrations = loadPersistedRegistrations(configDirs);

  if (config.transportMode === "legacy") {
    const legacy = await probeLegacyWidgets(config.tcpPort, configDirs);
    if (legacy) {
      if (!legacy.token) {
        throw new UniGetUIConnectionError(
          "auth",
          "Found legacy UniGetUI on port " +
            config.tcpPort +
            ", but CurrentSessionToken was not found. Check the UniGetUI Configuration Folder preference.",
        );
      }
      return legacy;
    }
    throw new UniGetUIConnectionError(
      "not-running",
      `Could not reach UniGetUI's legacy Widgets API on 127.0.0.1:${config.tcpPort}. Make sure UniGetUI is running with its Widgets/Background API enabled.`,
    );
  }

  if (config.transportMode === "named-pipe") {
    const customPipe = config.namedPipeName ? resolvePipeSocketPath(config.namedPipeName) : null;
    for (const reg of registrations) {
      if (normalizeTransportKind(reg.transport) !== "named-pipe") continue;
      const regSocket = resolvePipeSocketPath(reg.namedPipeName);
      if (customPipe && regSocket.toLowerCase() !== customPipe.toLowerCase()) continue;
      const live = await probeIpcCandidate("named-pipe", regSocket, reg.tcpPort, reg.token, reg.sessionKind);
      if (live) return live;
    }
    const fallbackSocket = resolvePipeSocketPath(config.namedPipeName || DEFAULT_PIPE_NAME);
    const matchingToken =
      registrations.find(
        (r) =>
          normalizeTransportKind(r.transport) === "named-pipe" &&
          resolvePipeSocketPath(r.namedPipeName).toLowerCase() === fallbackSocket.toLowerCase() &&
          r.token,
      )?.token ?? "";
    const fallbackLive = await probeIpcCandidate("named-pipe", fallbackSocket, config.tcpPort, matchingToken);
    if (fallbackLive) {
      if (!fallbackLive.token) {
        throw new UniGetUIConnectionError(
          "auth",
          "UniGetUI IPC API is running, but no session token was found in Configuration/IpcApiEndpoints. Check your UniGetUI Configuration Folder preference.",
        );
      }
      return fallbackLive;
    }
    throw new UniGetUIConnectionError(
      "not-running",
      `Could not connect to UniGetUI over named pipe (${fallbackSocket}). Ensure UniGetUI 2026.3+ is running.`,
    );
  }

  if (config.transportMode === "tcp") {
    for (const reg of registrations) {
      if (normalizeTransportKind(reg.transport) !== "tcp") continue;
      if (reg.tcpPort !== config.tcpPort) continue;
      const live = await probeIpcCandidate("tcp", undefined, reg.tcpPort, reg.token, reg.sessionKind);
      if (live) return live;
    }
    const matchingToken =
      registrations.find(
        (r) => normalizeTransportKind(r.transport) === "tcp" && r.tcpPort === config.tcpPort && r.token,
      )?.token ?? "";
    const fallbackLive = await probeIpcCandidate("tcp", undefined, config.tcpPort, matchingToken);
    if (fallbackLive) {
      if (!fallbackLive.token) {
        throw new UniGetUIConnectionError(
          "auth",
          `UniGetUI IPC API responded on 127.0.0.1:${config.tcpPort}, but no session token was found in Configuration/IpcApiEndpoints.`,
        );
      }
      return fallbackLive;
    }
    throw new UniGetUIConnectionError(
      "not-running",
      `Could not connect to UniGetUI IPC API on 127.0.0.1:${config.tcpPort}. Ensure UniGetUI is running with TCP IPC enabled.`,
    );
  }

  // Auto mode:
  // 1. Probe persisted IPC v1 registrations in UniGetUI's canonical order (headless first, newest first).
  for (const reg of registrations) {
    const kind = normalizeTransportKind(reg.transport);
    const socketPath = kind === "named-pipe" ? resolvePipeSocketPath(reg.namedPipeName) : undefined;
    const live = await probeIpcCandidate(kind, socketPath, reg.tcpPort, reg.token, reg.sessionKind);
    if (live) {
      if (!live.token) {
        throw new UniGetUIConnectionError(
          "auth",
          "Found a running UniGetUI IPC session, but its persisted token is empty. Restart UniGetUI and try again.",
        );
      }
      return live;
    }
  }

  // 2. Try default/configured pipe and TCP IPC endpoints in case metadata lives elsewhere.
  const defaultSocket = resolvePipeSocketPath(config.namedPipeName || DEFAULT_PIPE_NAME);
  const directPipe = await probeIpcCandidate("named-pipe", defaultSocket, config.tcpPort, "");
  if (directPipe) {
    throw new UniGetUIConnectionError(
      "auth",
      "UniGetUI 2026.3+ IPC API is running, but its session token could not be located. Set the UniGetUI Configuration Folder preference if using a portable install.",
    );
  }

  const directTcp = await probeIpcCandidate("tcp", undefined, config.tcpPort, "");
  if (directTcp) {
    throw new UniGetUIConnectionError(
      "auth",
      `UniGetUI 2026.3+ IPC API is listening on 127.0.0.1:${config.tcpPort}, but its session token could not be located. Set the UniGetUI Configuration Folder preference if using a portable install.`,
    );
  }

  // 3. Fall back to legacy Widgets API (UniGetUI 2026.1 / 3.x) on localhost:<tcpPort>.
  const legacy = await probeLegacyWidgets(config.tcpPort, configDirs);
  if (legacy) {
    if (!legacy.token) {
      throw new UniGetUIConnectionError(
        "auth",
        `Detected legacy UniGetUI on 127.0.0.1:${config.tcpPort}, but CurrentSessionToken was not found in Configuration.`,
      );
    }
    return legacy;
  }

  throw new UniGetUIConnectionError(
    "not-running",
    "UniGetUI is not reachable. Launch UniGetUI and ensure its local IPC or Background API is enabled in UniGetUI Settings.",
    { preDelivery: true },
  );
}

let cachedConnection: { fingerprint: string; epoch: number; connection: ResolvedConnection } | null = null;
let inFlightDiscovery: { fingerprint: string; epoch: number; promise: Promise<ResolvedConnection> } | null = null;
let connectionEpoch = 0;

export function invalidateCachedConnection(expectedEpoch?: number): void {
  if (expectedEpoch !== undefined && cachedConnection && cachedConnection.epoch !== expectedEpoch) {
    return;
  }
  connectionEpoch += 1;
  cachedConnection = null;
}

export async function getConnection(signal?: AbortSignal): Promise<{ connection: ResolvedConnection; epoch: number }> {
  const config = readClientConfig();
  const fingerprint = getConfigFingerprint(config);

  if (cachedConnection && cachedConnection.fingerprint === fingerprint) {
    return { connection: cachedConnection.connection, epoch: cachedConnection.epoch };
  }

  if (!inFlightDiscovery || inFlightDiscovery.fingerprint !== fingerprint) {
    const epoch = ++connectionEpoch;
    const promise = discoverConnection(config)
      .then((conn) => {
        if (connectionEpoch === epoch) {
          cachedConnection = { fingerprint, epoch, connection: conn };
        }
        return conn;
      })
      .finally(() => {
        if (inFlightDiscovery?.epoch === epoch) {
          inFlightDiscovery = null;
        }
      });
    // Prevent unhandled rejection crashes when all waiting callers abort before discovery finishes
    promise.catch(() => {});
    inFlightDiscovery = { fingerprint, epoch, promise };
  }

  const active = inFlightDiscovery;
  const connection = await raceWithAbort(active.promise, signal);
  return { connection, epoch: active.epoch };
}

function extractHttpErrorMessage(statusCode: number, body: string): string {
  const trimmed = body.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as { message?: string; error?: string; detail?: string };
      const msg = parsed.message || parsed.error || parsed.detail;
      if (typeof msg === "string" && msg.trim().length > 0) {
        return msg.trim();
      }
    } catch {
      // Plain text error body (standard for UniGetUI HTTP 400 responses)
    }
    return trimmed.slice(0, 300);
  }
  return `UniGetUI returned HTTP ${statusCode}.`;
}

async function sendIpcRequest<T>(
  method: "GET" | "POST",
  endpointPath: string,
  options?: {
    query?: Record<string, string | number | boolean | undefined | null>;
    jsonBody?: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
    requireAuth?: boolean;
    featureName?: string;
  },
): Promise<{ data: T; connection: ConnectionSummary }> {
  const requireAuth = options?.requireAuth !== false;
  const timeoutMs = options?.timeoutMs ?? REQUEST_TIMEOUT_MS;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { connection, epoch } = await getConnection(options?.signal);
    if (connection.protocol !== "ipc-v1") {
      throw new UniGetUILegacyUnsupportedError(options?.featureName || "This feature");
    }

    const requestPath = buildPathWithQuery(endpointPath, options?.query, requireAuth ? connection.token : undefined);

    try {
      const res = await localHttpRequest({
        socketPath: connection.socketPath,
        host: connection.host,
        port: connection.port,
        method,
        requestPath,
        jsonBody: options?.jsonBody,
        timeoutMs,
        signal: options?.signal,
      });

      if (res.statusCode === 401) {
        if (attempt === 0) {
          invalidateCachedConnection(epoch);
          continue;
        }
        throw new UniGetUIConnectionError(
          "auth",
          "UniGetUI rejected the session token (HTTP 401). Try refreshing or restarting UniGetUI.",
          { statusCode: 401 },
        );
      }

      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new UniGetUIConnectionError("http", extractHttpErrorMessage(res.statusCode, res.body), {
          statusCode: res.statusCode,
        });
      }

      if (!res.body.trim()) {
        return { data: {} as T, connection: toConnectionSummary(connection) };
      }

      try {
        const parsed = JSON.parse(res.body) as T;
        return { data: parsed, connection: toConnectionSummary(connection) };
      } catch (parseErr) {
        throw new UniGetUIConnectionError("invalid-response", "UniGetUI returned invalid JSON.", {
          cause: parseErr,
        });
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw error;
      }
      const canRetry =
        attempt === 0 &&
        error instanceof UniGetUIConnectionError &&
        (error.preDelivery || (method === "GET" && error.kind === "not-running"));

      if (canRetry) {
        invalidateCachedConnection(epoch);
        continue;
      }
      throw error;
    }
  }

  throw new UniGetUIConnectionError("not-running", "Failed to communicate with UniGetUI.");
}

async function sendLegacyRequest(
  endpointPath: string,
  query?: Record<string, string | number | boolean | undefined | null>,
  signal?: AbortSignal,
): Promise<{ body: string; connection: ConnectionSummary }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const { connection, epoch } = await getConnection(signal);
    const requestPath = buildPathWithQuery(endpointPath, query, connection.token);
    try {
      const res = await localHttpRequest({
        host: connection.host || "127.0.0.1",
        port: connection.port || DEFAULT_TCP_PORT,
        method: "GET",
        requestPath,
        timeoutMs: REQUEST_TIMEOUT_MS,
        signal,
      });

      if (res.statusCode === 401) {
        if (attempt === 0) {
          invalidateCachedConnection(epoch);
          continue;
        }
        throw new UniGetUIConnectionError(
          "auth",
          "Legacy UniGetUI rejected the session token (HTTP 401). Try refreshing or restarting UniGetUI.",
          { statusCode: 401 },
        );
      }

      if (res.statusCode < 200 || res.statusCode >= 300) {
        throw new UniGetUIConnectionError("http", extractHttpErrorMessage(res.statusCode, res.body), {
          statusCode: res.statusCode,
        });
      }

      return { body: res.body, connection: toConnectionSummary(connection) };
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw error;
      }
      if (attempt === 0 && error instanceof UniGetUIConnectionError && error.preDelivery) {
        invalidateCachedConnection(epoch);
        continue;
      }
      throw error;
    }
  }
  throw new UniGetUIConnectionError("not-running", "Failed to communicate with legacy UniGetUI.");
}

function buildPackageActionQuery(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Record<string, string | number | boolean | undefined> {
  return {
    packageId: pkg.id,
    manager: pkg.manager,
    packageSource: pkg.source || undefined,
    scope: options?.scope ?? pkg.reportedScope ?? undefined,
    version: options?.version,
    preRelease: options?.preRelease ? true : undefined,
    elevated: options?.elevated ? true : undefined,
    interactive: options?.interactive ? true : undefined,
    skipHash: options?.skipHash ? true : undefined,
    removeData: options?.removeData ? true : undefined,
    architecture: options?.architecture,
    location: options?.location,
    outputPath: options?.outputPath,
  };
}

// ============================================================================
// High-Level Snapshots & Queries
// ============================================================================

export async function fetchUpdatesSnapshot(signal?: AbortSignal): Promise<UpdatesSnapshot> {
  const { connection } = await getConnection(signal);

  if (connection.protocol === "legacy-widgets") {
    const res = await sendLegacyRequest("/widgets/v1/get_updates", undefined, signal);
    return {
      connection: res.connection,
      app: null,
      updates: parseLegacyUpdatesPayload(res.body),
      ignoredCount: null,
      activeOperationCount: null,
    };
  }

  const [updatesRes, appSettled, ignoredSettled, opsSettled] = await Promise.all([
    sendIpcRequest<PackageRecord[]>("GET", "/uniget/v1/packages/updates", { signal, featureName: "Software Updates" }),
    sendIpcRequest<IpcAppInfo>("GET", "/uniget/v1/app", { signal, featureName: "App Status" }).then(
      (r) => r.data,
      () => null,
    ),
    sendIpcRequest<IgnoredUpdateInfo[]>("GET", "/uniget/v1/packages/ignored", {
      signal,
      featureName: "Ignored Updates",
    }).then(
      (r) => (Array.isArray(r.data) ? r.data.length : null),
      () => null,
    ),
    sendIpcRequest<OperationInfo[]>("GET", "/uniget/v1/operations", { signal, featureName: "Operations" }).then(
      (r) =>
        Array.isArray(r.data) ? r.data.filter((op) => op.status === "running" || op.status === "inqueue").length : null,
      () => null,
    ),
  ]);

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  return {
    connection: updatesRes.connection,
    app: appSettled,
    updates: Array.isArray(updatesRes.data) ? updatesRes.data : [],
    ignoredCount: ignoredSettled,
    activeOperationCount: opsSettled,
  };
}

export async function fetchInstalledSnapshot(signal?: AbortSignal): Promise<InstalledSnapshot> {
  const [installedRes, appSettled] = await Promise.all([
    sendIpcRequest<PackageRecord[]>("GET", "/uniget/v1/packages/installed", {
      signal,
      featureName: "Installed Packages",
    }),
    sendIpcRequest<IpcAppInfo>("GET", "/uniget/v1/app", { signal, featureName: "App Status" }).then(
      (r) => r.data,
      () => null,
    ),
  ]);

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  return {
    connection: installedRes.connection,
    app: appSettled,
    packages: Array.isArray(installedRes.data) ? installedRes.data : [],
  };
}

export async function searchPackages(
  query: string,
  manager?: string,
  signal?: AbortSignal,
): Promise<{ connection: ConnectionSummary; packages: PackageRecord[] }> {
  const config = readClientConfig();
  const res = await sendIpcRequest<PackageRecord[]>("GET", "/uniget/v1/packages/search", {
    query: {
      query: query.trim(),
      manager: manager && manager !== "all" ? manager : undefined,
      maxResults: config.searchMaxResults,
    },
    timeoutMs: SEARCH_TIMEOUT_MS,
    signal,
    featureName: "Search Packages",
  });

  return {
    connection: res.connection,
    packages: Array.isArray(res.data) ? res.data : [],
  };
}

export async function fetchPackageDetails(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  signal?: AbortSignal,
): Promise<PackageDetailsInfo> {
  const res = await sendIpcRequest<PackageDetailsInfo>("GET", "/uniget/v1/packages/details", {
    query: buildPackageActionQuery(pkg),
    signal,
    featureName: "Package Details",
  });
  return res.data;
}

export async function fetchPackageVersions(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  signal?: AbortSignal,
): Promise<string[]> {
  const res = await sendIpcRequest<string[]>("GET", "/uniget/v1/packages/versions", {
    query: buildPackageActionQuery(pkg),
    signal,
    featureName: "Package Versions",
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchIgnoredUpdates(signal?: AbortSignal): Promise<IgnoredUpdateInfo[]> {
  const res = await sendIpcRequest<IgnoredUpdateInfo[]>("GET", "/uniget/v1/packages/ignored", {
    signal,
    featureName: "Ignored Updates",
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchOperationsSnapshot(signal?: AbortSignal): Promise<OperationsSnapshot> {
  const [opsRes, historyResult, appSettled] = await Promise.all([
    sendIpcRequest<OperationInfo[]>("GET", "/uniget/v1/operations", {
      signal,
      featureName: "Operations & History",
    }),
    sendIpcRequest<OperationHistoryEntry[]>("GET", "/uniget/v1/logs/history", {
      signal,
      featureName: "Operation History",
    }).then(
      (r) => ({ ok: true as const, data: Array.isArray(r.data) ? r.data : [] }),
      (err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") throw err;
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : "Failed to load operation history.",
        };
      },
    ),
    sendIpcRequest<IpcAppInfo>("GET", "/uniget/v1/app", { signal, featureName: "App Status" }).then(
      (r) => r.data,
      () => null,
    ),
  ]);

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  return {
    connection: opsRes.connection,
    app: appSettled,
    operations: Array.isArray(opsRes.data) ? opsRes.data : [],
    history: historyResult.ok ? historyResult.data : [],
    historyError: historyResult.ok ? null : historyResult.error,
  };
}

export async function fetchOperation(operationId: string, signal?: AbortSignal): Promise<OperationInfo> {
  const res = await sendIpcRequest<OperationInfo>("GET", `/uniget/v1/operations/${encodeURIComponent(operationId)}`, {
    signal,
    featureName: "Operation Status",
  });
  return res.data;
}

export async function fetchOperationOutput(
  operationId: string,
  tailLines = 250,
  signal?: AbortSignal,
): Promise<OperationOutputResult> {
  const res = await sendIpcRequest<OperationOutputResult>(
    "GET",
    `/uniget/v1/operations/${encodeURIComponent(operationId)}/output`,
    {
      query: { tailLines },
      signal,
      featureName: "Operation Output",
    },
  );
  return res.data;
}

export async function fetchManagersSourcesSnapshot(signal?: AbortSignal): Promise<ManagersSourcesSnapshot> {
  const [managersRes, sourcesResult, appSettled] = await Promise.all([
    sendIpcRequest<ManagerInfo[]>("GET", "/uniget/v1/managers", {
      signal,
      featureName: "Managers & Sources",
    }),
    sendIpcRequest<SourceInfo[]>("GET", "/uniget/v1/sources", { signal, featureName: "Sources" }).then(
      (r) => ({ ok: true as const, data: Array.isArray(r.data) ? r.data : [] }),
      (err: unknown) => {
        if (err instanceof Error && err.name === "AbortError") throw err;
        return {
          ok: false as const,
          error: err instanceof Error ? err.message : "Failed to load package sources.",
        };
      },
    ),
    sendIpcRequest<IpcAppInfo>("GET", "/uniget/v1/app", { signal, featureName: "App Status" }).then(
      (r) => r.data,
      () => null,
    ),
  ]);

  if (signal?.aborted) {
    throw createAbortError(signal);
  }

  return {
    connection: managersRes.connection,
    app: appSettled,
    managers: Array.isArray(managersRes.data) ? managersRes.data : [],
    sources: sourcesResult.ok ? sourcesResult.data : [],
    sourcesError: sourcesResult.ok ? null : sourcesResult.error,
  };
}

export async function fetchManagersList(signal?: AbortSignal): Promise<ManagerInfo[]> {
  const res = await sendIpcRequest<ManagerInfo[]>("GET", "/uniget/v1/managers", {
    signal,
    featureName: "Package Managers",
  });
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchManagerMaintenance(manager: string, signal?: AbortSignal): Promise<ManagerMaintenanceInfo> {
  const res = await sendIpcRequest<ManagerMaintenanceInfo>("GET", "/uniget/v1/managers/maintenance", {
    query: { manager },
    signal,
    featureName: "Manager Maintenance",
  });
  return res.data;
}

// ============================================================================
// Package Mutations (No Write Replay on Uncertain Responses)
// ============================================================================

export async function updatePackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const { connection } = await getConnection();
  if (connection.protocol === "legacy-widgets") {
    await sendLegacyRequest("/widgets/v1/update_package", { id: pkg.id });
    return { status: "success", message: `Queued update for ${pkg.id} in UniGetUI.` };
  }
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/update", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Update Package",
  });
  return res.data;
}

export async function updateAllPackages(manager?: string): Promise<PackageBulkOperationResult> {
  const { connection } = await getConnection();
  if (connection.protocol === "legacy-widgets") {
    if (manager && manager !== "all") {
      await sendLegacyRequest("/widgets/v1/update_all_packages_for_source", { source: manager });
      return { status: "success", message: `Queued all updates for ${manager} in UniGetUI.` };
    }
    await sendLegacyRequest("/widgets/v1/update_all_packages");
    return { status: "success", message: "Queued all available updates in UniGetUI." };
  }

  const endpoint =
    manager && manager !== "all" ? "/uniget/v1/packages/update-manager" : "/uniget/v1/packages/update-all";
  const res = await sendIpcRequest<PackageBulkOperationResult>("POST", endpoint, {
    query: manager && manager !== "all" ? { manager } : undefined,
    featureName: "Update All Packages",
  });
  return res.data;
}

export async function installPackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/install", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Install Package",
  });
  return res.data;
}

export async function reinstallPackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/reinstall", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Reinstall Package",
  });
  return res.data;
}

export async function repairPackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/uninstall-then-reinstall", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Repair Package",
  });
  return res.data;
}

export async function uninstallPackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/uninstall", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Uninstall Package",
  });
  return res.data;
}

export async function downloadPackage(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  options?: PackageOperationOptions,
): Promise<PackageOperationResult> {
  const res = await sendIpcRequest<PackageOperationResult>("POST", "/uniget/v1/packages/download", {
    query: buildPackageActionQuery(pkg, options),
    featureName: "Download Installer",
  });
  return res.data;
}

export async function ignorePackageUpdates(
  pkg: Pick<PackageRecord, "id" | "manager" | "source" | "reportedScope">,
  version?: string,
): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/packages/ignore", {
    query: buildPackageActionQuery(pkg, version ? { version } : undefined),
    featureName: "Ignore Updates",
  });
  return res.data;
}

export async function unignorePackageUpdates(
  pkg: Pick<PackageRecord, "id" | "manager"> & { source?: string; reportedScope?: string | null },
): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/packages/unignore", {
    query: {
      packageId: pkg.id,
      manager: pkg.manager,
      packageSource: pkg.source || undefined,
    },
    featureName: "Unignore Updates",
  });
  return res.data;
}

export async function showPackageInApp(pkg: Pick<PackageRecord, "id" | "source">): Promise<CommandResult> {
  const { connection } = await getConnection();
  if (connection.protocol === "legacy-widgets") {
    await sendLegacyRequest("/widgets/v1/view_on_wingetui");
    return { status: "success" };
  }
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/packages/show", {
    query: {
      packageId: pkg.id,
      packageSource: pkg.source || undefined,
    },
    featureName: "Show Package in UniGetUI",
  });
  return res.data;
}

// ============================================================================
// Operation Queue Mutations
// ============================================================================

export async function cancelOperation(operationId: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>(
    "POST",
    `/uniget/v1/operations/${encodeURIComponent(operationId)}/cancel`,
    { featureName: "Cancel Operation" },
  );
  return res.data;
}

export async function retryOperation(operationId: string, mode?: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>(
    "POST",
    `/uniget/v1/operations/${encodeURIComponent(operationId)}/retry`,
    {
      query: mode ? { mode } : undefined,
      featureName: "Retry Operation",
    },
  );
  return res.data;
}

export async function reorderOperation(operationId: string, action: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>(
    "POST",
    `/uniget/v1/operations/${encodeURIComponent(operationId)}/reorder`,
    {
      query: { action },
      featureName: "Reorder Operation",
    },
  );
  return res.data;
}

export async function forgetOperation(operationId: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>(
    "POST",
    `/uniget/v1/operations/${encodeURIComponent(operationId)}/forget`,
    { featureName: "Forget Operation" },
  );
  return res.data;
}

// ============================================================================
// App, Manager & Source Mutations
// ============================================================================

export async function openUniGetUIWindow(page?: string): Promise<CommandResult> {
  const { connection } = await getConnection();
  if (connection.protocol === "legacy-widgets") {
    await sendLegacyRequest(page === "updates" ? "/widgets/v1/view_on_wingetui" : "/widgets/v1/open_wingetui");
    return { status: "success" };
  }
  await sendIpcRequest<CommandResult>("POST", "/uniget/v1/app/show", { featureName: "Open UniGetUI" });
  if (page) {
    await sendIpcRequest<CommandResult>("POST", "/uniget/v1/app/navigate", {
      query: { page },
      featureName: "Navigate UniGetUI",
    });
  }
  return { status: "success" };
}

export async function reloadManager(managerName: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/managers/maintenance/reload", {
    jsonBody: { managerName },
    featureName: "Reload Manager",
  });
  return res.data;
}

export async function runManagerMaintenanceAction(
  managerName: string,
  action: string,
  confirm: boolean,
): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/managers/maintenance/action", {
    jsonBody: { managerName, action, confirm },
    featureName: "Manager Maintenance Action",
  });
  return res.data;
}

export async function setManagerEnabled(manager: string, enabled: boolean): Promise<ManagerInfo> {
  const res = await sendIpcRequest<ManagerInfo>("POST", "/uniget/v1/managers/set-enabled", {
    query: { manager, enabled },
    featureName: "Toggle Manager",
  });
  return res.data;
}

export async function setManagerNotifications(manager: string, enabled: boolean): Promise<ManagerInfo> {
  const res = await sendIpcRequest<ManagerInfo>("POST", "/uniget/v1/managers/set-update-notifications", {
    query: { manager, enabled },
    featureName: "Toggle Manager Notifications",
  });
  return res.data;
}

export async function addSource(manager: string, name: string, url?: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/sources/add", {
    query: {
      manager,
      name: name.trim(),
      url: url?.trim() || undefined,
    },
    featureName: "Add Source",
  });
  return res.data;
}

export async function removeSource(manager: string, name: string, url?: string): Promise<CommandResult> {
  const res = await sendIpcRequest<CommandResult>("POST", "/uniget/v1/sources/remove", {
    query: {
      manager,
      name: name.trim(),
      url: url?.trim() || undefined,
    },
    featureName: "Remove Source",
  });
  return res.data;
}

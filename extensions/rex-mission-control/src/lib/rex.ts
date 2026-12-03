import { getPreferenceValues } from "@raycast/api";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { accessSync, constants } from "node:fs";
import { isIP } from "node:net";
import { homedir, hostname } from "node:os";
import { basename, delimiter, join } from "node:path";
import { promisify } from "node:util";
import type {
  RexActivity,
  RexClient,
  RexHost,
  RexProcessEntry,
  RexProcessInfo,
  RexSession,
  RexSessionHost,
  RexStatusRecord,
} from "../types";

const execFileAsync = promisify(execFile);

// Windows ships the CLI as rex.exe and installs it on PATH; other platforms use a bare rex binary.
const isWindows = process.platform === "win32";
const CLI_NAME = isWindows ? "rex.exe" : "rex";

const REX_SERVER_CLI = [
  "Library",
  "Application Support",
  "com.superlogical.rex",
  "RexServer",
  "Versions",
  "Current",
  "Rex Server.app",
  "Contents",
  "MacOS",
  "rex",
];

function isExecutable(candidate: string): boolean {
  try {
    accessSync(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function findRexOnPath(): string | undefined {
  const pathValue = process.env.PATH;
  if (!pathValue) {
    return undefined;
  }

  for (const entry of pathValue.split(delimiter)) {
    // Windows PATH entries are commonly wrapped in double quotes.
    const directory = isWindows ? entry.trim().replace(/^"(.*)"$/, "$1") : entry;

    if (!directory) {
      continue;
    }

    const candidate = join(directory, CLI_NAME);
    if (isExecutable(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

function preferredCliPath(): string | undefined {
  const { cliPath } = getPreferenceValues<Preferences>();
  return cliPath?.trim() || undefined;
}

function cliCandidates(): string[] {
  const platformFallbacks: string[] = [];

  // The Rex installer puts rex.exe on PATH on Windows, so the macOS-only
  // Homebrew, ~/.local/bin and app-bundle locations are not searched there.
  if (!isWindows) {
    platformFallbacks.push(
      join(homedir(), ".local", "bin", "rex"),
      "/opt/homebrew/bin/rex",
      "/usr/local/bin/rex",
      join(homedir(), ...REX_SERVER_CLI),
    );
  }

  // The preference wins over PATH; REX_CLI remains supported for advanced setups.
  const candidates = [preferredCliPath(), process.env.REX_CLI, findRexOnPath(), ...platformFallbacks].filter(
    (candidate): candidate is string => Boolean(candidate),
  );

  return [...new Set(candidates)];
}

let resolvedCli: string | undefined;

function resolveCli(): string {
  if (resolvedCli) {
    return resolvedCli;
  }

  const candidate = cliCandidates().find(isExecutable);
  if (!candidate) {
    throw new Error(
      isWindows
        ? "Could not find the Rex CLI. Install Rex so rex.exe is on your PATH, or set the Rex CLI Path preference to the rex.exe path."
        : "Could not find the Rex CLI. Install Rex, or set the Rex CLI Path preference to the rex executable.",
    );
  }

  resolvedCli = candidate;
  return candidate;
}

function describeError(error: unknown): string {
  if (error && typeof error === "object") {
    const { stderr, message } = error as { stderr?: unknown; message?: unknown };
    if (typeof stderr === "string" && stderr.trim()) {
      return stderr.trim();
    }
    if (typeof message === "string" && message.trim()) {
      return message.trim();
    }
  }

  return "Rex returned an unexpected error.";
}

// Every Rex CLI call funnels through runRex. A workspace can contain many
// sessions and windows, and activity loading reads status and process info for
// every block, so cap how many child processes run at once. Waiters are queued
// FIFO instead of fanning out all at once.
const MAX_CONCURRENT_CLI_PROCESSES = 8;
// A stalled call (for example an unreachable remote host) must not hold a slot
// forever, or local actions queue behind it.
const CLI_TIMEOUT_MS = 30_000;

let activeCliProcesses = 0;
const pendingCliStarts: Array<() => void> = [];

function acquireCliSlot(): Promise<void> {
  if (activeCliProcesses < MAX_CONCURRENT_CLI_PROCESSES) {
    activeCliProcesses += 1;
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    pendingCliStarts.push(resolve);
  });
}

function releaseCliSlot(): void {
  const nextStart = pendingCliStarts.shift();

  // Hand the slot straight to the next waiter so the active count is unchanged.
  if (nextStart) {
    nextStart();
    return;
  }

  activeCliProcesses -= 1;
}

async function runRex(args: string[]): Promise<string> {
  const cli = resolveCli();

  await acquireCliSlot();

  try {
    const { stdout } = await execFileAsync(cli, args, { maxBuffer: 10 * 1024 * 1024, timeout: CLI_TIMEOUT_MS });
    return stdout;
  } catch (error) {
    if ((error as { killed?: boolean } | undefined)?.killed) {
      throw new Error(`Rex did not respond within ${CLI_TIMEOUT_MS / 1000} seconds.`);
    }
    throw new Error(describeError(error));
  } finally {
    releaseCliSlot();
  }
}

function parseJson<T>(stdout: string): T {
  const trimmed = stdout.trim();

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as T;
    }

    throw new Error("Rex returned an unexpected response.");
  }
}

export async function listSessions(): Promise<RexSession[]> {
  const response = parseJson<{ sessions?: RexSession[] }>(await runRex(["ls", "--json", "--autostart=false"]));

  if (!Array.isArray(response.sessions)) {
    throw new Error("Rex did not return a list of sessions.");
  }

  return response.sessions.filter(
    (session): session is RexSession => typeof session?.session_id === "string" && typeof session?.label === "string",
  );
}

type JsonRecord = Record<string, unknown>;

interface HostDetails {
  host: RexHost;
  endpoints: string[];
  /** Additional registry IDs that identify the same host. */
  aliases: string[];
}

interface LoadedHosts {
  hosts: RexHost[];
  details: HostDetails[];
  /** Keys for online hosts that are known without a check, such as this Mac. */
  localKeys: string[];
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(record: JsonRecord, key: string): string | undefined {
  const value = record[key];

  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readStringArray(record: JsonRecord, key: string): string[] {
  const value = record[key];

  if (typeof value === "string") {
    return value.trim() ? [value.trim()] : [];
  }

  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => (typeof item === "string" && item.trim() ? [item.trim()] : []));
}

function normalizeId(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeEndpoint(value: string): string {
  const trimmed = value.trim();
  let decoded = trimmed;

  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // Keep the original text when it contains a malformed escape.
  }

  return decoded.replace(/\/+$/, "").toLowerCase();
}

function isLocalHostId(candidate: string | undefined, localHostId: string | undefined): boolean {
  return Boolean(candidate && localHostId && normalizeId(candidate) === normalizeId(localHostId));
}

function readListenerEndpoints(status: JsonRecord): string[] {
  const listeners = status.listeners;

  if (!Array.isArray(listeners)) {
    return [];
  }

  return listeners.flatMap((listener) => {
    if (!isJsonRecord(listener)) {
      return [];
    }

    const endpoint = readString(listener, "endpoint");

    return endpoint ? [endpoint] : [];
  });
}

function localHostname(endpoints: string[]): string | undefined {
  for (const endpoint of endpoints) {
    try {
      const name = new URL(endpoint).hostname;
      const unwrappedName = name.replace(/^\[|\]$/g, "");

      if (name && name !== "localhost" && isIP(unwrappedName) === 0) {
        return name.replace(/\.local$/i, "");
      }
    } catch {
      // Some listeners use Unix socket URLs, which do not have a hostname.
    }
  }

  return hostname().replace(/\.local$/i, "") || undefined;
}

let hostDataInFlight: Promise<LoadedHosts> | undefined;

// Hosts, online checks, and remote sessions each need host data, often at the same time.
// Concurrent callers share one read instead of each spawning the same two CLI calls.
function loadHostData(): Promise<LoadedHosts> {
  hostDataInFlight ??= fetchHostData().finally(() => {
    hostDataInFlight = undefined;
  });

  return hostDataInFlight;
}

async function fetchHostData(): Promise<LoadedHosts> {
  const [hostsResult, statusResult] = await Promise.allSettled([
    runRex(["hosts", "--json", "--autostart=false"]),
    runRex(["api", "call", "server.status", "--autostart=false"]),
  ] as const);

  let registry: JsonRecord | undefined;
  let registryError: unknown;

  if (hostsResult.status === "fulfilled") {
    try {
      const parsed = parseJson<unknown>(hostsResult.value);

      if (isJsonRecord(parsed)) {
        registry = parsed;
      } else {
        throw new Error("Rex did not return host registry information.");
      }
    } catch (error) {
      registryError = error;
    }
  } else {
    registryError = hostsResult.reason;
  }

  let serverStatus: JsonRecord | undefined;

  if (statusResult.status === "fulfilled") {
    try {
      const parsed = parseJson<unknown>(statusResult.value);

      if (isJsonRecord(parsed)) {
        serverStatus = parsed;
      }
    } catch {
      // A malformed status only means this Mac's host ID is unknown.
    }
  }

  if (!registry && !serverStatus) {
    if (registryError instanceof Error) {
      throw registryError;
    }

    throw new Error("Rex did not return its hosts or server status.");
  }

  const rawHostsValue = registry?.hosts;
  const rawHosts = Array.isArray(rawHostsValue) ? rawHostsValue : [];

  if (rawHostsValue !== undefined && rawHostsValue !== null && !Array.isArray(rawHostsValue)) {
    throw new Error("Rex did not return a list of hosts.");
  }

  const home = registry && isJsonRecord(registry.home) ? registry.home : undefined;
  const homeLabel = home ? readString(home, "label") : undefined;
  const homeEndpoint = home ? readString(home, "endpoint") : undefined;
  const homeIsThisMachine = home?.this_machine === true;
  const localHostId = serverStatus ? readString(serverStatus, "host_id") : undefined;
  const localEndpoints = [
    ...(serverStatus ? readListenerEndpoints(serverStatus) : []),
    ...(homeIsThisMachine && homeEndpoint ? [homeEndpoint] : []),
  ];

  const configured: HostDetails[] = [];
  const seenIds = new Set<string>();
  const seenHostIds = new Set<string>();

  for (const rawHost of rawHosts) {
    if (!isJsonRecord(rawHost)) {
      continue;
    }

    // `rex hosts` wraps each registry entry as { host, from, held }; older output listed hosts directly.
    const record = isJsonRecord(rawHost.host) ? rawHost.host : rawHost;
    const rawId = readString(record, "id");
    const hostId = readString(record, "host_id");
    const label = readString(record, "label") ?? hostId ?? rawId;
    const id = rawId ?? hostId ?? label;

    if (!id || !label) {
      continue;
    }

    const normalizedId = normalizeId(id);

    if (seenIds.has(normalizedId) || (hostId && seenHostIds.has(normalizeId(hostId)))) {
      continue;
    }

    seenIds.add(normalizedId);

    if (hostId) {
      seenHostIds.add(normalizeId(hostId));
    }

    const endpoints = readStringArray(record, "endpoints");
    const endpoint = readString(record, "endpoint");

    if (endpoint && !endpoints.includes(endpoint)) {
      endpoints.push(endpoint);
    }

    configured.push({
      host: { id, label, host_id: hostId, is_local: false, endpoints: [...endpoints] },
      endpoints,
      aliases: [rawId, hostId].filter((value): value is string => Boolean(value)),
    });
  }

  let localConfigured: HostDetails | undefined;

  if (localHostId) {
    localConfigured = configured.find((entry) => isLocalHostId(entry.host.host_id, localHostId));
  }

  if (!localConfigured && localEndpoints.length > 0) {
    const normalizedLocalEndpoints = new Set(localEndpoints.map(normalizeEndpoint));
    localConfigured = configured.find((entry) =>
      entry.endpoints.some((endpoint) => normalizedLocalEndpoints.has(normalizeEndpoint(endpoint))),
    );
  }

  if (localConfigured) {
    localConfigured.host.is_local = true;
  }

  const localHostName = localHostname(localEndpoints);
  if (localConfigured && localHostName) {
    localConfigured.host.label = localHostName;
  }

  const details: HostDetails[] = [];
  const localKeys: string[] = [];

  if (serverStatus) {
    const id = localConfigured?.host.id ?? localHostId ?? "local";
    const label =
      localHostName ?? localConfigured?.host.label ?? (homeIsThisMachine ? homeLabel : undefined) ?? "This Mac";
    const endpoints = localConfigured?.endpoints ?? localEndpoints;
    const aliases = [
      ...(localConfigured?.aliases ?? []),
      ...(localConfigured?.host.host_id ? [localConfigured.host.host_id] : []),
      ...(localHostId ? [localHostId] : []),
      ...localEndpoints,
    ];

    details.push({
      host: {
        id,
        label,
        host_id: localHostId ?? localConfigured?.host.host_id,
        is_local: true,
        endpoints: [...endpoints],
      },
      endpoints,
      aliases: [...new Set(aliases)],
    });
    localKeys.push(id);
  } else if (localConfigured) {
    details.push(localConfigured);
  }

  for (const entry of configured) {
    if (entry === localConfigured) {
      continue;
    }

    details.push(entry);
  }

  const finalDetails: HostDetails[] = [];
  const finalIds = new Set<string>();
  const finalHostIds = new Set<string>();
  const finalEndpoints = new Set<string>();

  for (const entry of details) {
    const id = normalizeId(entry.host.id);
    const hostId = entry.host.host_id ? normalizeId(entry.host.host_id) : undefined;
    const endpoints = entry.endpoints.map(normalizeEndpoint).filter(Boolean);

    if (finalIds.has(id) || (hostId && finalHostIds.has(hostId))) {
      continue;
    }

    // The live registry can list the same server twice under different labels,
    // so collapse entries that share an endpoint and keep the first one.
    if (endpoints.some((endpoint) => finalEndpoints.has(endpoint))) {
      continue;
    }

    finalIds.add(id);

    if (hostId) {
      finalHostIds.add(hostId);
    }

    for (const endpoint of endpoints) {
      finalEndpoints.add(endpoint);
    }

    finalDetails.push(entry);
  }

  const hosts = finalDetails
    .map((entry) => entry.host)
    .sort((left, right) => left.label.localeCompare(right.label, undefined, { sensitivity: "base", numeric: true }));

  return { hosts, details: finalDetails, localKeys };
}

/**
 * Lists the hosts in the Rex host registry plus this Mac's local server. The
 * registry and server status are read-only and do not probe remote hosts.
 */
export async function loadHosts(): Promise<RexHost[]> {
  const { hosts } = await loadHostData();

  return hosts;
}

type HostCheckStatus = "reachable" | "unreachable";

interface HostIndex {
  byId: Map<string, string>;
  byHostId: Map<string, string>;
  byLabel: Map<string, string>;
  byEndpoint: Map<string, string>;
}

function addIndexEntry(index: Map<string, string>, value: string | undefined, hostKey: string): void {
  if (!value || index.has(value)) {
    return;
  }

  index.set(value, hostKey);
}

function buildHostIndex(details: HostDetails[]): HostIndex {
  const index: HostIndex = {
    byId: new Map(),
    byHostId: new Map(),
    byLabel: new Map(),
    byEndpoint: new Map(),
  };

  for (const entry of details) {
    const hostKey = entry.host.id;

    addIndexEntry(index.byId, normalizeId(hostKey), hostKey);
    addIndexEntry(index.byHostId, entry.host.host_id ? normalizeId(entry.host.host_id) : undefined, hostKey);
    addIndexEntry(index.byLabel, entry.host.label.trim().toLowerCase(), hostKey);

    for (const endpoint of entry.endpoints) {
      addIndexEntry(index.byEndpoint, normalizeEndpoint(endpoint), hostKey);
    }

    for (const alias of entry.aliases) {
      const normalizedAlias = normalizeId(alias);

      addIndexEntry(index.byId, normalizedAlias, hostKey);
      addIndexEntry(index.byHostId, normalizedAlias, hostKey);
    }
  }

  return index;
}

function normalizeCheckStatus(value: string): HostCheckStatus | undefined {
  const normalized = value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

  if (normalized === "reachable" || normalized === "online" || normalized === "up") {
    return "reachable";
  }

  if (
    normalized === "not reachable from here" ||
    normalized === "not reachable" ||
    normalized === "unreachable" ||
    normalized === "down" ||
    normalized === "offline"
  ) {
    return "unreachable";
  }

  return undefined;
}

function readCheckStatus(record: JsonRecord): HostCheckStatus | undefined {
  for (const key of ["status", "state", "reachable", "reachability"]) {
    const value = record[key];

    if (typeof value === "boolean") {
      if (key === "reachable" || key === "reachability") {
        return value ? "reachable" : "unreachable";
      }

      continue;
    }

    if (typeof value === "string") {
      const status = normalizeCheckStatus(value);

      if (status) {
        return status;
      }
    }
  }

  return undefined;
}

function readAttemptRecords(record: JsonRecord): JsonRecord[] {
  const attempts: JsonRecord[] = [];

  for (const key of ["attempts", "checks", "endpoints"]) {
    const value = record[key];

    if (!Array.isArray(value)) {
      continue;
    }

    for (const item of value) {
      if (isJsonRecord(item) && (readCheckStatus(item) || readString(item, "endpoint"))) {
        attempts.push(item);
      }
    }
  }

  return attempts;
}

function statusFromAttempts(attempts: JsonRecord[]): HostCheckStatus | undefined {
  let sawStatus = false;

  for (const attempt of attempts) {
    const status = readCheckStatus(attempt);

    if (!status) {
      continue;
    }

    sawStatus = true;

    if (status === "reachable") {
      return "reachable";
    }
  }

  return sawStatus ? "unreachable" : undefined;
}

function addMappedKey(target: Set<string>, index: Map<string, string>, value: string): void {
  const hostKey = index.get(value);

  if (hostKey) {
    target.add(hostKey);
  }
}

function addIdentifierKeys(record: JsonRecord, index: HostIndex, target: Set<string>): void {
  const records = [record];

  for (const key of ["host", "host_info"]) {
    const nested = record[key];

    if (isJsonRecord(nested)) {
      records.push(nested);
    }
  }

  for (const item of records) {
    for (const key of ["id", "host_id", "hostId"]) {
      const value = readString(item, key);

      if (!value) {
        continue;
      }

      const normalized = normalizeId(value);

      addMappedKey(target, index.byId, normalized);
      addMappedKey(target, index.byHostId, normalized);
    }

    for (const key of ["label", "host_label", "hostLabel"]) {
      const value = readString(item, key);

      if (value) {
        addMappedKey(target, index.byLabel, value.trim().toLowerCase());
      }
    }

    const hostValue = readString(item, "host");

    if (hostValue) {
      addMappedKey(target, index.byLabel, hostValue.trim().toLowerCase());
    }

    for (const endpoint of readStringArray(item, "endpoints")) {
      addMappedKey(target, index.byEndpoint, normalizeEndpoint(endpoint));
    }

    const endpoint = readString(item, "endpoint");

    if (endpoint) {
      addMappedKey(target, index.byEndpoint, normalizeEndpoint(endpoint));
    }
  }
}

interface ParsedHostCheck {
  keys: Set<string>;
  recognized: boolean;
  sawRecord: boolean;
}

function parseReachableHostKeys(value: unknown, details: HostDetails[]): ParsedHostCheck {
  const index = buildHostIndex(details);
  const keys = new Set<string>();
  const seen = new WeakSet<object>();
  const collectionKeys = new Set(["hosts", "results", "checks", "attempts", "endpoints", "servers", "items"]);
  let recognized = false;
  let sawRecord = false;

  const addContextKeys = (contextKey: string, target: Set<string>): boolean => {
    const before = target.size;
    const normalizedLabel = contextKey.trim().toLowerCase();

    addMappedKey(target, index.byLabel, normalizedLabel);
    addMappedKey(target, index.byId, normalizeId(contextKey));

    return target.size > before;
  };

  const visit = (node: unknown, depth: number, contextKey?: string): void => {
    if (depth > 10 || typeof node !== "object" || node === null || seen.has(node)) {
      return;
    }

    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        visit(item, depth + 1, contextKey);
      }

      return;
    }

    const record = node as JsonRecord;

    for (const [key, item] of Object.entries(record)) {
      if (collectionKeys.has(key.toLowerCase()) && Array.isArray(item)) {
        recognized = true;

        for (const entry of item) {
          visit(entry, depth + 1);
        }
      }
    }

    const attempts = readAttemptRecords(record);
    const status = readCheckStatus(record) ?? statusFromAttempts(attempts);

    if (status) {
      recognized = true;
      sawRecord = true;

      if (status === "reachable") {
        addIdentifierKeys(record, index, keys);

        if (contextKey) {
          addContextKeys(contextKey, keys);
        }
      }
    } else if (attempts.length > 0) {
      recognized = true;
    }

    for (const [key, item] of Object.entries(record)) {
      if (collectionKeys.has(key.toLowerCase())) {
        continue;
      }

      if (typeof item === "object" && item !== null) {
        visit(item, depth + 1, key);
      } else if (typeof item === "string" && normalizeCheckStatus(item) === "reachable") {
        const contextKeys = new Set<string>();

        if (addContextKeys(key, contextKeys)) {
          recognized = true;
          sawRecord = true;

          for (const hostKey of contextKeys) {
            keys.add(hostKey);
          }
        }
      }
    }
  };

  visit(value, 0);

  return { keys, recognized, sawRecord };
}

/**
 * Checks configured hosts for reachability on demand. This is the only host
 * operation that contacts remote servers, so call it only after a person asks
 * for online hosts. The local server is included when its status is available.
 */
export async function checkOnlineHosts(): Promise<string[]> {
  const { hosts, details, localKeys } = await loadHostData();

  const parsed = parseReachableHostKeys(
    parseJson<unknown>(await runRex(["hosts", "check", "--json", "--autostart=false"])),
    details,
  );

  if (!parsed.recognized) {
    throw new Error("Rex returned host check results this extension does not understand.");
  }

  const remoteHostCount = hosts.filter((host) => !host.is_local).length;

  if (!parsed.sawRecord && remoteHostCount > 0) {
    throw new Error("Rex did not report a status for any of the hosts it checked.");
  }

  return [...new Set([...localKeys, ...parsed.keys])];
}

function connectedAppClients(response: { clients?: RexClient[] }): RexClient[] {
  const clients = Array.isArray(response.clients) ? response.clients : [];

  return clients.filter((client) => client.info?.kind === "app" && client.connection_state !== "lost");
}

function pickAppClient(appClients: RexClient[], scope?: string): RexClient {
  const location = scope ? ` on ${scope}` : "";

  if (appClients.length === 0) {
    throw new Error(`No Rex app is connected${location}. Open Rex${location} and try again.`);
  }

  if (appClients.length > 1) {
    const names = appClients
      .map((client) => `${client.info?.label ?? client.info?.name ?? "Rex"} (${client.client_id})`)
      .join(", ");
    throw new Error(`Multiple Rex apps are connected${location}: ${names}. Quit the extra Rex apps and try again.`);
  }

  return appClients[0];
}

async function listAppClients(): Promise<RexClient[]> {
  const response = parseJson<{ clients?: RexClient[] }>(await runRex(["client", "ls", "--json", "--autostart=false"]));

  return connectedAppClients(response);
}

const REX_BUNDLE_ID = "com.superlogical.rex";
const APP_CONNECT_TIMEOUT_MS = 5000;
const APP_CONNECT_POLL_INTERVAL_MS = 250;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Launches the Rex desktop app. Only macOS has a documented way to open it;
 * on other platforms the person has to start Rex themselves.
 */
async function launchRexApp(): Promise<void> {
  if (process.platform === "darwin") {
    try {
      await execFileAsync("open", ["-b", REX_BUNDLE_ID]);
    } catch (error) {
      throw new Error("Rex is not running and could not be launched: " + describeError(error));
    }

    return;
  }

  throw new Error("Rex is not running. Start Rex, then try again.");
}

/**
 * Returns the connected Rex app, launching it first when none is connected.
 * The app takes a moment to connect after launch, so this polls briefly before
 * giving up instead of failing on the first check.
 */
export async function ensureAppClient(): Promise<RexClient> {
  const connected = await listAppClients();

  if (connected.length > 0) {
    return pickAppClient(connected);
  }

  await launchRexApp();

  const deadline = Date.now() + APP_CONNECT_TIMEOUT_MS;

  while (Date.now() < deadline) {
    await wait(APP_CONNECT_POLL_INTERVAL_MS);

    let appClients: RexClient[];
    try {
      appClients = await listAppClients();
    } catch {
      // The app may still be starting, so keep polling until the deadline.
      continue;
    }

    if (appClients.length > 0) {
      return pickAppClient(appClients);
    }
  }

  throw new Error("Rex was opened but no Rex app connected within 5 seconds. Open Rex and try again.");
}

/** Global `-S` arguments that route a CLI call to a remote host. */
function serverArgsForHost(host?: RexSessionHost): string[] {
  if (!host || host.is_local) {
    return [];
  }

  return ["-S", host.server ?? host.label];
}

export async function getAppClient(): Promise<RexClient> {
  return pickAppClient(await listAppClients());
}

/** Finds the Rex app connected to a remote host's server. */
export async function getHostAppClient(host: RexSessionHost): Promise<RexClient> {
  const server = host.server ?? host.label;
  const response = parseJson<{ clients?: RexClient[] }>(
    await runRex(["-S", server, "client", "ls", "--json", "--autostart=false"]),
  );

  return pickAppClient(connectedAppClients(response), host.label);
}

/**
 * Opens a session on its remote server by asking that server's Rex app client
 * to select it. The remote app owns the windows, so it does the actual showing.
 */
export async function selectRemoteSession(host: RexSessionHost, sessionId: string, windowId?: string): Promise<void> {
  const server = host.server ?? host.label;
  const appClient = await getHostAppClient(host);
  const clientArgs = ["-S", server, "-C", appClient.client_id, "do"];
  const selectArgs = [...clientArgs, "session.select", "session_id=" + sessionId];

  if (windowId) {
    selectArgs.push("window_id=" + windowId);
  }

  try {
    await runRex(selectArgs);
  } catch (selectionError) {
    try {
      await runRex([...clientArgs, "client.window.new"]);
      await runRex(selectArgs);
    } catch (windowError) {
      throw new Error(
        `Could not open the session on ${host.label}: ${describeError(selectionError)}. ` +
          `Opening a Rex window and retrying also failed: ${describeError(windowError)}`,
      );
    }
  }

  await bringRexToFront();
}

async function bringRexToFront(): Promise<void> {
  if (process.platform !== "darwin") {
    return;
  }

  try {
    await execFileAsync("open", ["-b", "com.superlogical.rex"]);
  } catch (error) {
    throw new Error("The session opened, but Rex could not be brought to the foreground: " + describeError(error));
  }
}

export async function selectSession(clientId: string | undefined, sessionId: string, windowId?: string): Promise<void> {
  const appClient = clientId ? { client_id: clientId } : await ensureAppClient();
  const selectArgs = ["-C", appClient.client_id, "do", "session.select", "session_id=" + sessionId];

  if (windowId) {
    selectArgs.push("window_id=" + windowId);
  }

  try {
    await runRex(selectArgs);
  } catch (selectionError) {
    try {
      await runRex(["-C", appClient.client_id, "do", "client.window.new"]);
      await runRex(selectArgs);
    } catch (windowError) {
      // With no window open, Rex rejects every `do` action, including client.window.new.
      // Reopening the app on macOS makes it open a window, after which the select can run.
      if (!(await selectAfterReopeningRex(selectArgs))) {
        throw new Error(
          "Could not open the session: " +
            describeError(selectionError) +
            ". Opening a Rex window and retrying also failed: " +
            describeError(windowError),
        );
      }
    }
  }

  await bringRexToFront();
}

const REOPEN_WINDOW_TIMEOUT_MS = 5_000;
const REOPEN_WINDOW_POLL_MS = 250;

async function selectAfterReopeningRex(selectArgs: string[]): Promise<boolean> {
  if (process.platform !== "darwin") {
    return false;
  }

  try {
    await execFileAsync("open", ["-b", "com.superlogical.rex"]);
  } catch {
    return false;
  }

  const deadline = Date.now() + REOPEN_WINDOW_TIMEOUT_MS;

  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, REOPEN_WINDOW_POLL_MS));

    try {
      await runRex(selectArgs);
      return true;
    } catch {
      // The window may not be ready yet; keep trying until the deadline.
    }
  }

  return false;
}

async function callSessionApi<T>(
  sessionId: string,
  method: string,
  args?: Record<string, unknown>,
  host?: RexSessionHost,
): Promise<T> {
  const cliArgs = [...serverArgsForHost(host), "api", "call", "--session", sessionId, method];

  if (args) {
    cliArgs.push(JSON.stringify(args));
  }

  cliArgs.push("--autostart=false");

  return parseJson<T>(await runRex(cliArgs));
}

const SHELL_BLOCK_FLAVOR = "com.superlogical.terminal.shell";

export interface CreateSessionRequest {
  label: string;
  initial_windows: Array<{ layout: { block: { flavor: string } } }>;
}

export function buildCreateSessionRequest(label: string): CreateSessionRequest {
  return {
    label,
    initial_windows: [{ layout: { block: { flavor: SHELL_BLOCK_FLAVOR } } }],
  };
}

export function parseCreateSessionOutput(stdout: string): string {
  const response = parseJson<{ session_id?: unknown }>(stdout);

  if (typeof response.session_id !== "string" || !response.session_id) {
    throw new Error("Rex created the session but did not return a session ID.");
  }

  return response.session_id;
}

export async function createSession(label: string): Promise<string> {
  const args = ["api", "call", "session.create", JSON.stringify(buildCreateSessionRequest(label)), "--autostart=false"];

  return parseCreateSessionOutput(await runRex(args));
}

export async function destroySession(sessionId: string, host?: RexSessionHost): Promise<void> {
  await runRex([
    ...serverArgsForHost(host),
    "api",
    "call",
    "--session",
    sessionId,
    "session.destroy",
    "--autostart=false",
  ]);
}

export async function renameSession(sessionId: string, label: string, host?: RexSessionHost): Promise<void> {
  await runRex([
    ...serverArgsForHost(host),
    "api",
    "call",
    "--session",
    sessionId,
    "session.set_label",
    JSON.stringify({ session_id: sessionId, label }),
    "--autostart=false",
  ]);
}

const PROGRAM_STATUS_METHOD = "com.superlogical.terminal.program_status";
const PROCESS_METHOD = "com.superlogical.terminal.process";

interface RexViewBlock {
  block_id?: string | null;
  label?: string;
  creator_name?: string;
  flavor?: string;
  host_id?: string;
  owner?: string | null;
}

interface RexPlacedBlock extends RexViewBlock {
  block_id: string;
}

interface RexViewLayer {
  blocks?: RexViewBlock[] | null;
}

interface RexViewWindow {
  window_id?: string | null;
  label?: string;
  focused_block_id?: string | null;
  layers?: RexViewLayer[] | null;
}

interface RexView {
  label?: string;
  windows?: RexViewWindow[] | null;
}

/** A window inside a Rex session, as listed by the Rex app's session sidebar. */
export interface RexSessionWindow {
  window_id: string;
  label: string;
  /** The focused block's foreground (or child) process, like the Rex sidebar's tab title. */
  process_name?: string;
  /** The process's working directory, with the home directory abbreviated to `~`. */
  directory?: string;
  /** The full working directory, for copy actions. */
  cwd?: string;
  /** The focused process executable path, for its icon. */
  process_path?: string;
}

export interface RexSessionWindows {
  session: RexSession;
  windows: RexSessionWindow[];
}

/** A session whose windows could not be loaded, while other sessions still loaded. */
export interface RexSessionWindowsLoadFailure {
  session_id: string;
  session_label: string;
  message: string;
}

export interface RexSessionWindowsLoadResult {
  sessions: RexSessionWindows[];
  failedSessions: RexSessionWindowsLoadFailure[];
}

/** Returns a window's placed blocks in layout order, without duplicate block IDs. */
function windowBlocks(window: RexViewWindow): RexPlacedBlock[] {
  const blocks: RexPlacedBlock[] = [];
  const seenBlockIds = new Set<string>();

  for (const layer of Array.isArray(window.layers) ? window.layers : []) {
    for (const block of Array.isArray(layer?.blocks) ? layer.blocks : []) {
      const blockId = block?.block_id;

      if (typeof blockId !== "string" || !blockId || seenBlockIds.has(blockId)) {
        continue;
      }

      seenBlockIds.add(blockId);
      blocks.push({ ...block, block_id: blockId });
    }
  }

  return blocks;
}

/** Mirrors the Rex sidebar: the focused block labels the tab, falling back to the first block. */
function representativeWindowBlock(window: RexViewWindow): RexPlacedBlock | undefined {
  const blocks = windowBlocks(window);
  const focusedBlockId = typeof window.focused_block_id === "string" ? window.focused_block_id.trim() : "";

  return blocks.find((block) => block.block_id === focusedBlockId) ?? blocks[0];
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function processEntryName(entry: RexProcessEntry | null | undefined): string | undefined {
  if (!entry) {
    return undefined;
  }

  return (
    nonEmptyString(entry.name) ?? nonEmptyString(entry.argv0) ?? nonEmptyString(entry.path && basename(entry.path))
  );
}

/** Abbreviates a process working directory relative to the owning host's home directory. */
function abbreviateHomeDirectory(cwd: string | undefined, home: string | undefined): string | undefined {
  if (!cwd) {
    return undefined;
  }

  const homeDirectory = nonEmptyString(home);
  if (!homeDirectory) {
    return cwd;
  }

  const trimmedHome = homeDirectory.replace(/[\\/]+$/, "");

  if (!trimmedHome) {
    return cwd;
  }

  if (cwd === trimmedHome) {
    return "~";
  }

  for (const separator of ["/", "\\"]) {
    if (cwd.startsWith(trimmedHome + separator)) {
      return "~" + cwd.slice(trimmedHome.length);
    }
  }

  return cwd;
}

async function readWindowProcessLabel(
  session: RexSession,
  block: RexPlacedBlock,
): Promise<Pick<RexSessionWindow, "process_name" | "directory" | "cwd" | "process_path">> {
  try {
    const info = await callSessionApi<RexProcessInfo>(
      session.session_id,
      PROCESS_METHOD,
      { session_id: session.session_id, block_id: block.block_id },
      session.host,
    );
    const entry = info?.foreground ?? info?.child;
    const processName = processEntryName(entry);
    const cwd = nonEmptyString(entry?.cwd) ?? nonEmptyString(info?.child?.cwd);
    const processPath = nonEmptyString(entry?.path);
    const directory = abbreviateHomeDirectory(
      cwd,
      nonEmptyString(info?.home) ?? (session.host && !session.host.is_local ? undefined : homedir()),
    );

    return {
      ...(processName ? { process_name: processName } : {}),
      ...(directory ? { directory } : {}),
      ...(cwd ? { cwd } : {}),
      ...(processPath ? { process_path: processPath } : {}),
    };
  } catch {
    // A failed process read only costs the richer label; the window stays listed.
    return {};
  }
}

async function readSessionWindows(view: RexView, session: RexSession): Promise<RexSessionWindow[]> {
  const windows = Array.isArray(view.windows) ? view.windows : [];
  const loaded = await Promise.all(
    windows.map(async (window): Promise<RexSessionWindow | undefined> => {
      if (!window) {
        return undefined;
      }

      const windowId = typeof window.window_id === "string" ? window.window_id.trim() : "";

      if (!windowId) {
        return undefined;
      }

      const block = representativeWindowBlock(window);
      const processLabel = block ? await readWindowProcessLabel(session, block) : {};

      return { window_id: windowId, label: window.label || "Window", ...processLabel };
    }),
  );

  return loaded.filter((window): window is RexSessionWindow => window !== undefined);
}

async function loadSessionWindowsForSession(session: RexSession): Promise<RexSessionWindows> {
  const view = await callSessionApi<RexView>(
    session.session_id,
    "session.view",
    { session_id: session.session_id },
    session.host,
  );

  return { session, windows: await readSessionWindows(view, session) };
}

/**
 * Lists the windows in each session with one read-only `session.view` call per
 * session on the server that owns it. Sessions load independently so one
 * failed view does not hide the windows from the sessions that answered, and a
 * session with no windows is a valid result rather than a failure.
 */
export async function loadSessionWindows(sessions: RexSession[]): Promise<RexSessionWindowsLoadResult> {
  const results = await Promise.allSettled(sessions.map(loadSessionWindowsForSession));
  const loaded: RexSessionWindows[] = [];
  const failedSessions: RexSessionWindowsLoadFailure[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      loaded.push(result.value);
      return;
    }

    const session = sessions[index];
    failedSessions.push({
      session_id: session.session_id,
      session_label: session.label,
      message: describeError(result.reason),
    });
  });

  return { sessions: loaded, failedSessions };
}

export interface RexRemoteSessionLoad {
  sessions: RexSession[];
  /** The local server's host details, when they are available. */
  localHost?: RexSessionHost;
  /** Labels of hosts whose session list could not be read. */
  unavailableHosts: string[];
}

function toSessionHost(host: RexHost, server?: string): RexSessionHost {
  return { id: host.id, label: host.label, server, is_local: host.is_local };
}

async function listHostSessions(host: RexHost): Promise<RexSession[]> {
  const server = host.label;
  const response = parseJson<{ sessions?: RexSession[] }>(
    await runRex(["-S", server, "session", "ls", "--json", "--autostart=false"]),
  );

  if (!Array.isArray(response.sessions)) {
    throw new Error(`Rex did not return a list of sessions from ${server}.`);
  }

  return response.sessions
    .filter(
      (session): session is RexSession => typeof session?.session_id === "string" && typeof session?.label === "string",
    )
    .map((session) => ({
      session_id: session.session_id,
      label: session.label,
      host: toSessionHost(host, server),
    }));
}

/**
 * Lists sessions on every remote host in the registry. Hosts are queried in
 * parallel and settled independently so one unreachable host neither blocks
 * nor discards the sessions from the hosts that answered.
 */
export async function loadRemoteSessions(): Promise<RexRemoteSessionLoad> {
  const { hosts } = await loadHostData();
  const local = hosts.find((host) => host.is_local);
  const remoteHosts = hosts.filter((host) => !host.is_local);
  const results = await Promise.allSettled(remoteHosts.map(listHostSessions));
  const sessions: RexSession[] = [];
  const unavailableHosts: string[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      sessions.push(...result.value);
      return;
    }

    unavailableHosts.push(remoteHosts[index].label);
  });

  return {
    sessions,
    localHost: local ? toSessionHost(local) : undefined,
    unavailableHosts,
  };
}

interface RexStatusResponse {
  records?: RexStatusRecord[] | null;
}

function hasStatusId(status: RexStatusRecord): boolean {
  return typeof status.id === "string" && status.id.trim().length > 0;
}

// Serialises a status payload with sorted keys so two records can be compared regardless of key order.
function canonicalStatusValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalStatusValue);
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;

    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((key) => [key, canonicalStatusValue(record[key])]),
    );
  }

  return value;
}

// The status payload without the fields that legitimately differ between an id-less summary and the
// identified record it echoes.
function statusFingerprint(status: RexStatusRecord): string {
  const payload: Record<string, unknown> = { ...status };

  delete payload.id;
  delete payload.updated_at;

  return JSON.stringify(canonicalStatusValue(payload));
}

/**
 * Rex sometimes reports the same status twice: an id-less summary record and an identified record.
 * Drops an id-less record only when an identified record carries the same payload, so genuinely
 * different identified records survive.
 */
function withoutIdlessStatusEchoes(records: RexStatusRecord[]): RexStatusRecord[] {
  const identifiedFingerprints = new Set(records.filter(hasStatusId).map(statusFingerprint));

  return records.filter((record) => hasStatusId(record) || !identifiedFingerprints.has(statusFingerprint(record)));
}

export type RexActivityRead = "status" | "process";

/** A block whose status or process read failed while the rest of the load succeeded. */
export interface RexActivityReadFailure {
  session_id: string;
  session_label: string;
  window_id: string;
  window_label: string;
  block_id: string;
  block_label: string;
  reads: RexActivityRead[];
  message: string;
}

interface RexActivityLoadBatch {
  activities: RexActivity[];
  failedReads: RexActivityReadFailure[];
}

function describeReadFailure(
  block: Omit<RexActivityReadFailure, "reads" | "message">,
  failures: Array<{ read: RexActivityRead; reason: unknown }>,
): RexActivityReadFailure | undefined {
  if (failures.length === 0) {
    return undefined;
  }

  return {
    session_id: block.session_id,
    session_label: block.session_label,
    window_id: block.window_id,
    window_label: block.window_label,
    block_id: block.block_id,
    block_label: block.block_label,
    reads: failures.map((failure) => failure.read),
    // Both reads failing is common when a session stops mid-load, so collapse identical reasons.
    message: Array.from(new Set(failures.map((failure) => describeError(failure.reason)))).join("; "),
  };
}

async function loadBlockActivities(
  sessionId: string,
  sessionLabel: string,
  windowId: string,
  windowLabel: string,
  block: RexPlacedBlock,
): Promise<RexActivityLoadBatch> {
  const [statusResult, processResult] = await Promise.allSettled([
    callSessionApi<RexStatusResponse>(sessionId, PROGRAM_STATUS_METHOD, {
      session_id: sessionId,
      block_id: block.block_id,
    }),
    callSessionApi<RexProcessInfo>(sessionId, PROCESS_METHOD, {
      session_id: sessionId,
      block_id: block.block_id,
    }),
  ] as const);

  const process = processResult.status === "fulfilled" ? processResult.value : undefined;
  const records =
    statusResult.status === "fulfilled" && Array.isArray(statusResult.value?.records) ? statusResult.value.records : [];

  const blockDetails = {
    session_id: sessionId,
    session_label: sessionLabel,
    window_id: windowId,
    window_label: windowLabel,
    block_id: block.block_id,
    block_label: block.label || block.flavor || block.creator_name || "Terminal",
    creator_name: block.creator_name,
    flavor: block.flavor,
    host_id: block.host_id,
    owner: block.owner ?? undefined,
  };

  // The fallback row below is still returned so the pane is listed, but the failed reads are
  // reported so callers can tell unreadable activity apart from genuinely idle panes.
  const readFailure = describeReadFailure(blockDetails, [
    ...(statusResult.status === "rejected" ? [{ read: "status" as const, reason: statusResult.reason }] : []),
    ...(processResult.status === "rejected" ? [{ read: "process" as const, reason: processResult.reason }] : []),
  ]);
  const failedReads = readFailure ? [readFailure] : [];

  if (records.length === 0) {
    return {
      activities: [
        {
          ...blockDetails,
          id: `${sessionId}:${windowId}:${block.block_id}:process`,
          process,
        },
      ],
      failedReads,
    };
  }

  return {
    activities: withoutIdlessStatusEchoes(records).map((status) => ({
      ...blockDetails,
      id: `${sessionId}:${windowId}:${block.block_id}:${status.id || "root"}`,
      status,
      process,
    })),
    failedReads,
  };
}

async function loadWindowActivities(
  sessionId: string,
  sessionLabel: string,
  window: RexViewWindow,
): Promise<RexActivityLoadBatch> {
  const windowId = typeof window.window_id === "string" ? window.window_id : "";

  if (!windowId) {
    return { activities: [], failedReads: [] };
  }

  const windowLabel = window.label || "Window";
  const blocks = windowBlocks(window);

  const activityGroups = await Promise.all(
    blocks.map((block) => loadBlockActivities(sessionId, sessionLabel, windowId, windowLabel, block)),
  );

  return {
    activities: activityGroups.flatMap((group) => group.activities),
    failedReads: activityGroups.flatMap((group) => group.failedReads),
  };
}

async function loadSessionActivities(session: RexSession): Promise<RexActivityLoadBatch> {
  const view = await callSessionApi<RexView>(session.session_id, "session.view", {
    session_id: session.session_id,
  });
  const sessionLabel = view.label || session.label;
  const windows = Array.isArray(view.windows) ? view.windows : [];
  const activityGroups = await Promise.all(
    windows.map((window) => loadWindowActivities(session.session_id, sessionLabel, window)),
  );

  return {
    activities: activityGroups.flatMap((group) => group.activities),
    failedReads: activityGroups.flatMap((group) => group.failedReads),
  };
}

/** A session whose activity could not be loaded, while other sessions still loaded. */
export interface RexActivityLoadFailure {
  session_id: string;
  session_label: string;
  message: string;
}

export interface RexActivityLoadResult {
  activities: RexActivity[];
  failedSessions: RexActivityLoadFailure[];
  /** Blocks whose status or process read failed; their fallback rows are still in `activities`. */
  failedReads: RexActivityReadFailure[];
}

/**
 * Shows one pane for a status record ID reported by multiple blocks. Keep the
 * newest report; rows without a status ID remain pane-specific.
 */
export function dedupeActivityStatusIds(activities: RexActivity[]): RexActivity[] {
  const latestById = new Map<string, RexActivity>();
  const reportTime = (activity: RexActivity): number => {
    const time = Date.parse(activity.status?.updated_at ?? "");
    return Number.isNaN(time) ? 0 : time;
  };

  for (const activity of activities) {
    const id = activity.status?.id?.trim();
    if (!id) {
      continue;
    }

    const current = latestById.get(id);
    if (!current || reportTime(activity) > reportTime(current)) {
      latestById.set(id, activity);
    }
  }

  return activities.filter((activity) => {
    const id = activity.status?.id?.trim();
    return !id || latestById.get(id) === activity;
  });
}

/**
 * Lists every placed block in every session, with one activity per reported
 * program status. Blocks with no reported status get a fallback activity so
 * idle panes still appear. Status and process reads fail independently and are
 * reported in `failedReads`, and a session that closes mid-load is reported
 * separately instead of hiding the sessions that loaded.
 */
export async function loadActivities(): Promise<RexActivityLoadResult> {
  const sessions = await listSessions();
  const results = await Promise.allSettled(sessions.map(loadSessionActivities));
  const activities: RexActivity[] = [];
  const failedSessions: RexActivityLoadFailure[] = [];
  const failedReads: RexActivityReadFailure[] = [];

  results.forEach((result, index) => {
    if (result.status === "fulfilled") {
      activities.push(...result.value.activities);
      failedReads.push(...result.value.failedReads);
      return;
    }

    const session = sessions[index];
    failedSessions.push({
      session_id: session.session_id,
      session_label: session.label,
      message: describeError(result.reason),
    });
  });

  return { activities, failedSessions, failedReads };
}

const ACTIVITY_EVENT_INITIAL_RETRY_MS = 500;
const ACTIVITY_EVENT_MAX_RETRY_MS = 10_000;
const ACTIVITY_EVENT_MAX_LINE_LENGTH = 1024 * 1024;

export interface RexActivityEventStreamOptions {
  onEvent: (event: RexActivityEvent) => void;
  /** Called when the stream stops unexpectedly so the caller can reload a snapshot. */
  onResync: () => void;
  /** Called after a replacement stream spawns so the caller can reload changes from the reconnect gap. */
  onReconnect?: () => void;
  /** Called with true when a stream process starts and false when it stops unexpectedly. */
  onConnectionChange?: (connected: boolean) => void;
  /** Called when the stream cannot start, such as when the Rex CLI is missing. */
  onError?: (error: Error) => void;
}

/** A normalized Rex event that can be applied to a loaded activity snapshot. */
export type RexActivityEvent =
  | { type: "program_status_changed"; session_id: string; block_id: string; status: RexStatusRecord }
  | { type: "program_status_removed"; session_id: string; block_id: string; ids: string[] }
  | {
      type: "process_changed";
      session_id: string;
      block_id: string;
      foreground: RexProcessEntry | null;
      ancestors: RexProcessEntry[] | null;
    }
  | { type: "child_exited"; session_id: string; block_id: string; exit_code: number; error?: string }
  | { type: "session_label_changed"; session_id: string; label?: string }
  | { type: "window_label_changed"; session_id: string; window_id: string; label?: string }
  | { type: "window_closed"; session_id: string; window_id: string }
  | { type: "session_destroyed"; session_id: string }
  | { type: "session_created"; session_id?: string }
  | { type: "session_view_changed"; session_id: string; revision: number }
  | { type: "event_dropped" }
  | { type: "block_created"; session_id: string; block_id?: string }
  | { type: "block_closed"; session_id: string; block_id: string }
  | { type: "window_created"; session_id: string; window_id?: string };

/** IDs are canonical with a kind prefix such as session:, block: or window:. */
function normalizeEntityId(value: string): string {
  return value.trim().replace(/^(session|block|window):/i, "");
}

function sameEntityId(left: string | undefined, right: string): boolean {
  return typeof left === "string" && left.trim().length > 0 && normalizeEntityId(left) === normalizeEntityId(right);
}

function readLabel(payload: JsonRecord): string | undefined {
  return (
    readString(payload, "label") ??
    readString(payload, "new_label") ??
    readString(payload, "session_label") ??
    readString(payload, "window_label")
  );
}

function readStatusOwner(value: unknown): RexStatusRecord["owner"] {
  if (!isJsonRecord(value)) {
    return undefined;
  }

  const name = readString(value, "name");
  const pid = typeof value.pid === "number" ? value.pid : undefined;

  if (!name || pid === undefined) {
    return undefined;
  }

  return { name, pid };
}

function readStatusRecord(value: unknown): RexStatusRecord | undefined {
  if (!isJsonRecord(value)) {
    return undefined;
  }

  const state = readString(value, "state");

  if (!state) {
    return undefined;
  }

  return {
    id: readString(value, "id"),
    state,
    kind: readString(value, "kind"),
    progress: typeof value.progress === "number" ? value.progress : null,
    app: readString(value, "app"),
    effective_app: readString(value, "effective_app"),
    title: readString(value, "title"),
    msg: readString(value, "msg"),
    updated_at: readString(value, "updated_at") ?? "",
    owner: readStatusOwner(value.owner) ?? null,
  };
}

function readProcessEntry(value: unknown): RexProcessEntry | null {
  if (!isJsonRecord(value) || typeof value.pid !== "number") {
    return null;
  }

  return {
    pid: value.pid,
    user_id: typeof value.user_id === "number" ? value.user_id : 0,
    name: readString(value, "name") ?? readString(value, "argv0") ?? "",
    user: readString(value, "user"),
    path: readString(value, "path"),
    invoked_path: readString(value, "invoked_path"),
    argv0: readString(value, "argv0"),
    script: readString(value, "script"),
    cwd: readString(value, "cwd"),
  };
}

function readProcessEntries(value: unknown): RexProcessEntry[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  return value.flatMap((item) => {
    const entry = readProcessEntry(item);

    return entry ? [entry] : [];
  });
}

function decodeSessionEvent(
  type: string,
  payload: JsonRecord,
  sessionId: string | undefined,
): RexActivityEvent | undefined {
  switch (type) {
    case "program_status_changed": {
      const status = readStatusRecord(payload.record);
      const blockId = readString(payload, "block_id");

      if (!sessionId || !blockId || !status) {
        return undefined;
      }

      return { type, session_id: sessionId, block_id: blockId, status };
    }
    case "program_status_removed": {
      const blockId = readString(payload, "block_id");
      const rawIds = payload.ids;
      const ids = Array.isArray(rawIds) ? rawIds.flatMap((id) => (typeof id === "string" ? [id] : [])) : [];

      if (!sessionId || !blockId) {
        return undefined;
      }

      return { type, session_id: sessionId, block_id: blockId, ids };
    }
    case "process_changed": {
      const blockId = readString(payload, "block_id");

      if (!sessionId || !blockId) {
        return undefined;
      }

      return {
        type,
        session_id: sessionId,
        block_id: blockId,
        foreground: readProcessEntry(payload.foreground),
        ancestors: readProcessEntries(payload.ancestors),
      };
    }
    case "child_exited": {
      const blockId = readString(payload, "block_id");
      const exitCode = typeof payload.exit_code === "number" ? payload.exit_code : undefined;

      if (!sessionId || !blockId || exitCode === undefined) {
        return undefined;
      }

      return {
        type,
        session_id: sessionId,
        block_id: blockId,
        exit_code: exitCode,
        error: readString(payload, "error"),
      };
    }
    case "session_label_changed": {
      if (!sessionId) {
        return undefined;
      }

      return { type, session_id: sessionId, label: readLabel(payload) };
    }
    case "window_label_changed": {
      const windowId = readString(payload, "window_id") ?? readString(payload, "id");

      if (!sessionId || !windowId) {
        return undefined;
      }

      return { type, session_id: sessionId, window_id: windowId, label: readLabel(payload) };
    }
    case "window_closed": {
      const windowId = readString(payload, "window_id") ?? readString(payload, "id");

      if (!sessionId || !windowId) {
        return undefined;
      }

      return { type, session_id: sessionId, window_id: windowId };
    }
    case "session_destroyed":
      return sessionId ? { type, session_id: sessionId } : undefined;
    case "session_created":
      return { type, session_id: sessionId };
    case "session_view_changed": {
      const revision = typeof payload.revision === "number" ? payload.revision : undefined;

      if (!sessionId || revision === undefined) {
        return undefined;
      }

      return { type, session_id: sessionId, revision };
    }
    case "event_dropped":
      return { type };
    case "block_created": {
      if (!sessionId) {
        return undefined;
      }

      return { type, session_id: sessionId, block_id: readString(payload, "block_id") ?? readString(payload, "id") };
    }
    case "block_closed": {
      const blockId = readString(payload, "block_id") ?? readString(payload, "id");

      if (!sessionId || !blockId) {
        return undefined;
      }

      return { type, session_id: sessionId, block_id: blockId };
    }
    case "window_created": {
      if (!sessionId) {
        return undefined;
      }

      return {
        type,
        session_id: sessionId,
        window_id: readString(payload, "window_id") ?? readString(payload, "id"),
      };
    }
    default:
      return undefined;
  }
}

/**
 * Decodes the NDJSON envelope that rex events streams. Session events wrap a
 * block (or session) event, and unknown shapes are ignored rather than guessed at.
 */
function decodeActivityEvent(value: unknown): RexActivityEvent | undefined {
  if (!isJsonRecord(value) || value.type !== "event" || !isJsonRecord(value.payload)) {
    return undefined;
  }

  const envelope = value.payload;

  if (envelope.type === "session_event") {
    if (!isJsonRecord(envelope.payload)) {
      return undefined;
    }

    const rawEvent = envelope.payload.event;

    if (!isJsonRecord(rawEvent)) {
      return undefined;
    }

    let type = readString(rawEvent, "type");

    if (!type) {
      return undefined;
    }

    let payload = isJsonRecord(rawEvent.payload) ? rawEvent.payload : {};

    // Block and window events add a wrapper whose payload names the real event.
    if (type !== "session_event" && isJsonRecord(payload.payload)) {
      const name = readString(payload, "name");

      if (name) {
        const wrapperPayload = payload;
        const innerPayload = isJsonRecord(wrapperPayload.payload) ? wrapperPayload.payload : {};
        const blockId = readString(wrapperPayload, "block_id");
        const windowId = readString(wrapperPayload, "window_id");

        type = name;
        payload = {
          ...innerPayload,
          ...(blockId && !readString(innerPayload, "block_id") ? { block_id: blockId } : {}),
          ...(windowId && !readString(innerPayload, "window_id") ? { window_id: windowId } : {}),
        };
      }
    }

    return decodeSessionEvent(type, payload, readString(envelope.payload, "session_id"));
  }

  const type = readString(envelope, "type");

  if (!type) {
    return undefined;
  }

  const payload = isJsonRecord(envelope.payload) ? envelope.payload : {};

  return decodeSessionEvent(type, payload, readString(payload, "session_id") ?? readString(envelope, "session_id"));
}

/**
 * Streams Rex events until the returned function is called. The stream exits
 * when the CLI or server goes away, so it reports a resync and retries with
 * bounded backoff instead of leaving the view silently stale.
 */
export function subscribeActivityEvents(options: RexActivityEventStreamOptions): () => void {
  let stopped = false;
  let child: ChildProcess | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelay = ACTIVITY_EVENT_INITIAL_RETRY_MS;
  let attempt = 0;
  let lineBuffer = "";

  const clearRetryTimer = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = undefined;
    }
  };

  const scheduleRetry = () => {
    if (stopped || retryTimer) {
      return;
    }

    options.onConnectionChange?.(false);
    options.onResync();

    const delay = retryDelay;
    retryDelay = Math.min(retryDelay * 2, ACTIVITY_EVENT_MAX_RETRY_MS);
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      start();
    }, delay);
  };

  const handleLine = (line: string) => {
    if (stopped || !line.trim()) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      // NDJSON can include diagnostics; a malformed line is not a stream failure.
      return;
    }

    const event = decodeActivityEvent(parsed);

    if (!event) {
      return;
    }

    // Data is flowing, so reset the backoff for the next unexpected disconnect.
    retryDelay = ACTIVITY_EVENT_INITIAL_RETRY_MS;
    options.onEvent(event);
  };

  const handleChunk = (chunk: string) => {
    if (stopped) {
      return;
    }

    lineBuffer += chunk;

    let newlineIndex = lineBuffer.indexOf("\n");

    while (newlineIndex >= 0) {
      const line = lineBuffer.slice(0, newlineIndex).replace(/\r$/, "");
      lineBuffer = lineBuffer.slice(newlineIndex + 1);
      handleLine(line);
      newlineIndex = lineBuffer.indexOf("\n");
    }

    if (lineBuffer.length > ACTIVITY_EVENT_MAX_LINE_LENGTH) {
      // A runaway line would otherwise grow without bound until the next newline.
      lineBuffer = "";
    }
  };

  function start(): void {
    if (stopped) {
      return;
    }

    let cli: string;
    try {
      cli = resolveCli();
    } catch (error) {
      stopped = true;
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
      return;
    }

    const next = spawn(cli, ["events", "--all", "--json", "--autostart=false"], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    const isReconnect = attempt > 0;
    attempt += 1;
    child = next;
    lineBuffer = "";

    let finished = false;
    const finish = () => {
      if (finished) {
        return;
      }

      finished = true;

      if (child === next) {
        child = undefined;
      }

      lineBuffer = "";
      scheduleRetry();
    };

    next.stdout?.setEncoding("utf8");
    next.stdout?.on("data", handleChunk);
    next.stderr?.setEncoding("utf8");
    // Drain stderr so a chatty server cannot block on a full pipe.
    next.stderr?.on("data", () => undefined);
    next.on("error", finish);
    next.on("exit", finish);
    next.once("spawn", () => {
      if (stopped) {
        return;
      }

      options.onConnectionChange?.(true);

      if (isReconnect) {
        options.onReconnect?.();
      }
    });
  }

  start();

  return () => {
    stopped = true;
    clearRetryTimer();

    const current = child;
    child = undefined;

    if (current) {
      current.removeAllListeners();
      current.kill();
    }
  };
}

export interface ActivityPatchContext {
  /**
   * Highest session.view revision seen per session. Events can arrive out of
   * order, so the caller keeps this across resyncs and passes the same map.
   */
  revisions?: Map<string, number>;
}

interface ActivityPatchOutcome {
  result: RexActivityLoadResult;
  resync: boolean;
}

type StatusChangedEvent = Extract<RexActivityEvent, { type: "program_status_changed" }>;
type StatusRemovedEvent = Extract<RexActivityEvent, { type: "program_status_removed" }>;
type ProcessChangedEvent = Extract<RexActivityEvent, { type: "process_changed" }>;
type ChildExitedEvent = Extract<RexActivityEvent, { type: "child_exited" }>;
type SessionLabelChangedEvent = Extract<RexActivityEvent, { type: "session_label_changed" }>;
type WindowLabelChangedEvent = Extract<RexActivityEvent, { type: "window_label_changed" }>;
type WindowClosedEvent = Extract<RexActivityEvent, { type: "window_closed" }>;
type SessionDestroyedEvent = Extract<RexActivityEvent, { type: "session_destroyed" }>;

function revisionKey(sessionId: string): string {
  return normalizeEntityId(sessionId);
}

function activityBlockKey(activity: RexActivity): string {
  return [activity.session_id, activity.window_id, activity.block_id].map(normalizeEntityId).join("|");
}

function statusRowSuffix(status: RexStatusRecord | undefined): string {
  return status?.id?.trim() || "root";
}

function activityRowId(activity: RexActivity, suffix: string): string {
  return activity.session_id + ":" + activity.window_id + ":" + activity.block_id + ":" + suffix;
}

function rowsForBlock(activities: RexActivity[], event: { session_id: string; block_id: string }): number[] {
  const indices: number[] = [];

  activities.forEach((activity, index) => {
    if (sameEntityId(activity.session_id, event.session_id) && sameEntityId(activity.block_id, event.block_id)) {
      indices.push(index);
    }
  });

  return indices;
}

function mapIfChanged<T>(items: T[], map: (item: T) => T): T[] {
  let changed = false;
  const mapped = items.map((item) => {
    const next = map(item);

    if (next !== item) {
      changed = true;
    }

    return next;
  });

  return changed ? mapped : items;
}

function filterIfChanged<T>(items: T[], predicate: (item: T) => boolean): T[] {
  const filtered = items.filter(predicate);

  return filtered.length === items.length ? items : filtered;
}

/**
 * Drops an id-less status row only when the same block also has an identified
 * row with the same payload, mirroring the snapshot loader's dedupe.
 */
function withoutIdlessBlockStatusEchoes(activities: RexActivity[]): RexActivity[] {
  const groups = new Map<string, RexActivity[]>();

  for (const activity of activities) {
    const key = activityBlockKey(activity);
    const group = groups.get(key);

    if (group) {
      group.push(activity);
    } else {
      groups.set(key, [activity]);
    }
  }

  const dropped = new Set<RexActivity>();

  for (const group of groups.values()) {
    const statuses = group.flatMap((activity) => (activity.status ? [activity.status] : []));

    if (statuses.length < 2) {
      continue;
    }

    const kept = new Set(withoutIdlessStatusEchoes(statuses));

    for (const activity of group) {
      if (activity.status && !kept.has(activity.status)) {
        dropped.add(activity);
      }
    }
  }

  return dropped.size === 0 ? activities : activities.filter((activity) => !dropped.has(activity));
}

function patchStatusChanged(result: RexActivityLoadResult, event: StatusChangedEvent): ActivityPatchOutcome {
  const indices = rowsForBlock(result.activities, event);

  if (indices.length === 0) {
    // The snapshot has no row for this block, so its layout has to be reloaded.
    return { result, resync: true };
  }

  const template = result.activities[indices[0]];
  const suffix = statusRowSuffix(event.status);
  const existingIndex = indices.find((index) => statusRowSuffix(result.activities[index].status) === suffix);

  // A replayed or delayed event must not replace a newer status already loaded.
  if (existingIndex !== undefined) {
    const loadedTime = Date.parse(result.activities[existingIndex].status?.updated_at ?? "");
    const eventTime = Date.parse(event.status.updated_at);

    if (eventTime < loadedTime) {
      return { result, resync: false };
    }
  }

  const process = existingIndex === undefined ? template.process : result.activities[existingIndex].process;
  const row: RexActivity = {
    ...template,
    id: activityRowId(template, suffix),
    status: event.status,
    process,
  };
  const activities = [...result.activities];

  if (existingIndex !== undefined) {
    activities[existingIndex] = row;
  } else {
    // A status replaces the block's status-less fallback row; otherwise it is added.
    const fallbackIndex = indices.find((index) => !activities[index].status);

    if (fallbackIndex !== undefined) {
      activities[fallbackIndex] = row;
    } else {
      activities.splice(indices[indices.length - 1] + 1, 0, row);
    }
  }

  return { result: { ...result, activities: withoutIdlessBlockStatusEchoes(activities) }, resync: false };
}

function patchStatusRemoved(result: RexActivityLoadResult, event: StatusRemovedEvent): ActivityPatchOutcome {
  const indices = rowsForBlock(result.activities, event);

  if (indices.length === 0 || event.ids.length === 0) {
    return { result, resync: false };
  }

  const template = result.activities[indices[0]];
  const removedIds = new Set(event.ids.map((id) => id.trim()));
  const indexSet = new Set(indices);
  const activities: RexActivity[] = [];
  let insertAt: number | undefined;

  result.activities.forEach((activity, index) => {
    if (!indexSet.has(index)) {
      activities.push(activity);
      return;
    }

    if (insertAt === undefined) {
      insertAt = activities.length;
    }

    if (!activity.status) {
      activities.push(activity);
      return;
    }

    const id = activity.status.id?.trim() || "";

    if (!removedIds.has(id)) {
      activities.push(activity);
    }
  });

  if (rowsForBlock(activities, event).length === 0) {
    activities.splice(insertAt ?? activities.length, 0, {
      ...template,
      id: activityRowId(template, "process"),
      status: undefined,
      process: template.process,
    });
  }

  return { result: { ...result, activities }, resync: false };
}

function withProcess(activity: RexActivity, process: RexProcessInfo): RexActivity {
  return { ...activity, process };
}

function patchProcessChanged(result: RexActivityLoadResult, event: ProcessChangedEvent): ActivityPatchOutcome {
  const indices = rowsForBlock(result.activities, event);

  if (indices.length === 0) {
    return { result, resync: true };
  }

  const indexSet = new Set(indices);
  const activities = result.activities.map((activity, index) => {
    if (!indexSet.has(index)) {
      return activity;
    }

    const previous = activity.process;

    return withProcess(activity, {
      ...(previous ?? { last_exit: null }),
      foreground: event.foreground,
      ancestors: event.ancestors,
      // A process change does not clear the last exit status.
      last_exit: previous?.last_exit ?? null,
    });
  });

  return { result: { ...result, activities }, resync: false };
}

function patchChildExited(result: RexActivityLoadResult, event: ChildExitedEvent): ActivityPatchOutcome {
  const indices = rowsForBlock(result.activities, event);

  if (indices.length === 0) {
    return { result, resync: true };
  }

  const indexSet = new Set(indices);
  const activities = result.activities.map((activity, index) => {
    if (!indexSet.has(index)) {
      return activity;
    }

    const previous = activity.process;

    return withProcess(activity, {
      ...(previous ?? { last_exit: null }),
      last_exit: {
        exit_code: event.exit_code,
        ...(event.error ? { error: event.error } : {}),
      },
    });
  });

  return { result: { ...result, activities }, resync: false };
}

function patchSessionLabel(result: RexActivityLoadResult, event: SessionLabelChangedEvent): ActivityPatchOutcome {
  const label = event.label?.trim();

  if (!label) {
    return { result, resync: true };
  }

  const activities = mapIfChanged(result.activities, (activity) =>
    sameEntityId(activity.session_id, event.session_id) ? { ...activity, session_label: label } : activity,
  );
  const failedSessions = mapIfChanged(result.failedSessions, (failure) =>
    sameEntityId(failure.session_id, event.session_id) ? { ...failure, session_label: label } : failure,
  );
  const failedReads = mapIfChanged(result.failedReads, (failure) =>
    sameEntityId(failure.session_id, event.session_id) ? { ...failure, session_label: label } : failure,
  );

  if (
    activities === result.activities &&
    failedSessions === result.failedSessions &&
    failedReads === result.failedReads
  ) {
    return { result, resync: false };
  }

  return { result: { ...result, activities, failedSessions, failedReads }, resync: false };
}

function patchWindowLabel(result: RexActivityLoadResult, event: WindowLabelChangedEvent): ActivityPatchOutcome {
  const label = event.label?.trim();

  if (!label) {
    return { result, resync: true };
  }

  const activities = mapIfChanged(result.activities, (activity) =>
    sameEntityId(activity.session_id, event.session_id) && sameEntityId(activity.window_id, event.window_id)
      ? { ...activity, window_label: label }
      : activity,
  );
  const failedReads = mapIfChanged(result.failedReads, (failure) =>
    sameEntityId(failure.session_id, event.session_id) && sameEntityId(failure.window_id, event.window_id)
      ? { ...failure, window_label: label }
      : failure,
  );

  if (activities === result.activities && failedReads === result.failedReads) {
    return { result, resync: false };
  }

  return { result: { ...result, activities, failedReads }, resync: false };
}

function patchWindowClosed(result: RexActivityLoadResult, event: WindowClosedEvent): ActivityPatchOutcome {
  const activities = filterIfChanged(
    result.activities,
    (activity) =>
      !(sameEntityId(activity.session_id, event.session_id) && sameEntityId(activity.window_id, event.window_id)),
  );
  const failedReads = filterIfChanged(
    result.failedReads,
    (failure) =>
      !(sameEntityId(failure.session_id, event.session_id) && sameEntityId(failure.window_id, event.window_id)),
  );

  if (activities === result.activities && failedReads === result.failedReads) {
    return { result, resync: false };
  }

  return { result: { ...result, activities, failedReads }, resync: false };
}

function patchSessionDestroyed(
  result: RexActivityLoadResult,
  event: SessionDestroyedEvent,
  context?: ActivityPatchContext,
): ActivityPatchOutcome {
  context?.revisions?.delete(revisionKey(event.session_id));

  const activities = filterIfChanged(
    result.activities,
    (activity) => !sameEntityId(activity.session_id, event.session_id),
  );
  const failedSessions = filterIfChanged(
    result.failedSessions,
    (failure) => !sameEntityId(failure.session_id, event.session_id),
  );
  const failedReads = filterIfChanged(
    result.failedReads,
    (failure) => !sameEntityId(failure.session_id, event.session_id),
  );

  if (
    activities === result.activities &&
    failedSessions === result.failedSessions &&
    failedReads === result.failedReads
  ) {
    return { result, resync: false };
  }

  return { result: { ...result, activities, failedSessions, failedReads }, resync: false };
}

/**
 * Applies one streamed event to a loaded activity snapshot. Events that only
 * add or remove structure return resync: true so the caller reloads a snapshot
 * instead of reconstructing layout from partial information.
 */
export function applyActivityEvent(
  result: RexActivityLoadResult,
  event: RexActivityEvent,
  context?: ActivityPatchContext,
): ActivityPatchOutcome {
  switch (event.type) {
    case "program_status_changed":
      return patchStatusChanged(result, event);
    case "program_status_removed":
      return patchStatusRemoved(result, event);
    case "process_changed":
      return patchProcessChanged(result, event);
    case "child_exited":
      return patchChildExited(result, event);
    case "session_label_changed":
      return patchSessionLabel(result, event);
    case "window_label_changed":
      return patchWindowLabel(result, event);
    case "window_closed":
      return patchWindowClosed(result, event);
    case "session_destroyed":
      return patchSessionDestroyed(result, event, context);
    case "session_view_changed": {
      const revisions = context?.revisions;

      if (!revisions) {
        return { result, resync: true };
      }

      const key = revisionKey(event.session_id);
      const known = revisions.get(key);

      if (known === undefined || event.revision > known) {
        revisions.set(key, event.revision);
        return { result, resync: true };
      }

      return { result, resync: false };
    }
    case "session_created":
    case "event_dropped":
    case "block_created":
    case "block_closed":
    case "window_created":
      return { result, resync: true };
    default:
      return { result, resync: false };
  }
}

/**
 * Focuses the activity's block: first telling the Rex app to show the session
 * and window, then focusing the exact block on the server.
 */
export async function focusActivity(activity: RexActivity): Promise<void> {
  await selectSession(undefined, activity.session_id, activity.window_id);

  await callSessionApi(activity.session_id, "session.focus_block", {
    session_id: activity.session_id,
    block_id: activity.block_id,
  });
}

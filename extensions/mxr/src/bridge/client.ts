import { getPreferenceValues } from "@raycast/api";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const DEFAULT_PORT = 42829;
const TIMEOUT_MS = 20_000;
const LOCAL_PROBE_TIMEOUT_MS = 1_000;

export const SELECTION_CHANGED_MESSAGE =
  "Saved mxr connection changed. Close and reopen this command so mail and drafts stay in their original workspace.";

const OWN_HOST_UNAVAILABLE_MESSAGE =
  "This session uses this Mac's own mxr daemon for the selected mailbox, and that daemon did not answer. Start mxr or reopen this command.";

const REMOTE_UNAUTHORIZED_MESSAGE =
  "The remote mxr host rejected this paired connection. It may be revoked or expired. Run `mxr connect` and approve this device on the host.";

const REMOTE_STOPPING_MESSAGE =
  "The remote mxr host is stopping or its mail daemon is unavailable. Wait for the host to return and retry.";

const REMOTE_MISMATCH_MESSAGE =
  "The remote mxr host, workspace or grants no longer match this saved connection. Keep your work separate and pair again with `mxr connect`.";

export class BridgeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly remote = false,
  ) {
    super(message);
    this.name = "BridgeError";
  }
}

export class BridgeTimeoutError extends BridgeError {
  constructor(remote = false) {
    super(
      remote
        ? "The remote mxr host took too long to answer. Check the host or retry."
        : "mxr took too long to answer. Is a sync or reindex running?",
      undefined,
      "timeout",
      remote,
    );
    this.name = "BridgeTimeoutError";
  }
}

interface WorkspaceIdentity {
  workspace_id: string;
  recovery_generation: string;
}

interface SelectedRemote {
  origin: string;
  clientId: string;
  hostId: string;
  workspaceId: string;
  recoveryGeneration: string;
  capabilities: string[];
  mailSecret: string;
}

interface ConnectionStateSnapshot {
  present: boolean;
  generation?: number;
  selected?: SelectedRemote;
}

type BridgeTarget =
  | { kind: "local"; ownHost: false; base: string }
  | { kind: "local"; ownHost: true; base: string; workspace: WorkspaceIdentity }
  | { kind: "remote"; base: string; bearer: string; selected: SelectedRemote; webEnabled: boolean };

interface PinnedSession {
  dataDir: string;
  fingerprint: string;
  target: BridgeTarget;
  remoteVerified?: Promise<void>;
}

let pinnedSession: PinnedSession | undefined;
let pendingSession: Promise<PinnedSession> | undefined;
let cachedToken: { key: string; value: string } | undefined;

export function resetSessionTarget(): void {
  pinnedSession = undefined;
  pendingSession = undefined;
  cachedToken = undefined;
}

function dataDirectory(): string {
  const { dataDirectory } = getPreferenceValues<Preferences>();
  return (
    dataDirectory?.trim() ||
    process.env.MXR_CONFIG_DIR?.trim() ||
    join(homedir(), "Library", "Application Support", "mxr")
  );
}

async function readTrimmed(path: string): Promise<string | undefined> {
  try {
    const text = (await readFile(path, "utf8")).trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

async function readLocalPort(dir: string): Promise<number | undefined> {
  const value = await readTrimmed(join(dir, "bridge-port"));
  const port = Number(value);
  if (value && /^\d+$/.test(value) && port > 0 && port <= 65535) {
    return port;
  }
  return undefined;
}

function parseSelectedRemote(rawSelected: unknown): SelectedRemote {
  if (!rawSelected || typeof rawSelected !== "object" || Array.isArray(rawSelected)) {
    throw new BridgeError(
      "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  const selected = rawSelected as Record<string, unknown>;
  if (
    typeof selected.origin !== "string" ||
    typeof selected.client_id !== "string" ||
    typeof selected.mail_secret !== "string"
  ) {
    throw new BridgeError(
      "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  const clientId = selected.client_id.trim();
  const mailSecret = selected.mail_secret.trim();
  if (!clientId || clientId.includes(":") || !/^[0-9a-f]{64}$/.test(mailSecret)) {
    throw new BridgeError(
      "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  let url: URL;
  try {
    url = new URL(selected.origin.trim());
  } catch {
    throw new BridgeError(
      "Saved mxr connection state has an invalid remote URL. Inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new BridgeError(
      "Saved mxr connection state requires an HTTPS origin with no path or credentials. Inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  for (const field of ["host_id", "workspace_id", "recovery_generation"] as const) {
    if (selected[field] !== undefined && typeof selected[field] !== "string") {
      throw new BridgeError(
        "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
        undefined,
        "invalid_connection_state",
      );
    }
  }
  let capabilities = ["mail_read"];
  if (selected.capabilities !== undefined) {
    if (
      !Array.isArray(selected.capabilities) ||
      !selected.capabilities.every((entry) => typeof entry === "string" && entry.trim().length > 0)
    ) {
      throw new BridgeError(
        "Saved mxr connection state has invalid grants. Preserve client-connection.json and inspect it with `mxr connect --status`.",
        undefined,
        "invalid_connection_state",
      );
    }
    capabilities = selected.capabilities.map((entry) => entry.trim());
  }
  return {
    origin: url.origin,
    clientId,
    hostId: typeof selected.host_id === "string" ? selected.host_id.trim() : "",
    workspaceId: typeof selected.workspace_id === "string" ? selected.workspace_id.trim() : "",
    recoveryGeneration: typeof selected.recovery_generation === "string" ? selected.recovery_generation.trim() : "",
    capabilities,
    mailSecret,
  };
}

async function readConnectionState(dir: string): Promise<ConnectionStateSnapshot> {
  let raw: string;
  try {
    raw = await readFile(join(dir, "client-connection.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { present: false };
    }
    throw new BridgeError(
      "Could not read saved mxr connection state. Check permissions on client-connection.json.",
      undefined,
      "invalid_connection_state",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BridgeError(
      "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new BridgeError(
      "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
      undefined,
      "invalid_connection_state",
    );
  }
  const record = parsed as Record<string, unknown>;
  let generation: number | undefined;
  if (record.generation !== undefined) {
    if (typeof record.generation !== "number" || !Number.isInteger(record.generation) || record.generation < 0) {
      throw new BridgeError(
        "Saved mxr connection state is invalid. Preserve client-connection.json and inspect it with `mxr connect --status`.",
        undefined,
        "invalid_connection_state",
      );
    }
    generation = record.generation;
  }
  if (record.selected === undefined || record.selected === null) {
    return { present: true, generation };
  }
  return {
    present: true,
    generation,
    selected: parseSelectedRemote(record.selected),
  };
}

function connectionFingerprint(state: ConnectionStateSnapshot): string {
  return JSON.stringify({
    present: state.present,
    generation: state.generation ?? null,
    selected: state.selected
      ? {
          origin: state.selected.origin,
          clientId: state.selected.clientId,
          hostId: state.selected.hostId,
          workspaceId: state.selected.workspaceId,
          recoveryGeneration: state.selected.recoveryGeneration,
          capabilities: state.selected.capabilities,
        }
      : null,
  });
}

async function resolveUnpairedLocalBase(dir: string): Promise<string> {
  const port = await readLocalPort(dir);
  if (port !== undefined) {
    return `http://127.0.0.1:${port}`;
  }
  const hasExplicitFolder = Boolean(
    getPreferenceValues<Preferences>().dataDirectory?.trim() || process.env.MXR_CONFIG_DIR?.trim(),
  );
  if (hasExplicitFolder) {
    throw new BridgeError(
      "Check the mxr data folder in Raycast settings or MXR_CONFIG_DIR and start mxr for that profile.",
      undefined,
      "invalid_data_directory",
    );
  }
  return `http://127.0.0.1:${DEFAULT_PORT}`;
}

async function fetchLocalToken(base: string, signal: AbortSignal): Promise<string | undefined> {
  const response = await fetch(`${base}/api/v1/auth/local-token`, {
    method: "GET",
    signal,
  });
  if (!response.ok) return undefined;
  const body = (await response.json()) as { token?: unknown };
  return typeof body?.token === "string" && body.token.trim() ? body.token.trim() : undefined;
}

async function matchOwnHostLocalBridge(
  dir: string,
  localBase: string,
  selected: SelectedRemote,
): Promise<WorkspaceIdentity | undefined> {
  if (!selected.hostId || !selected.workspaceId || !selected.recoveryGeneration) {
    return undefined;
  }
  const probeSignal = AbortSignal.timeout(LOCAL_PROBE_TIMEOUT_MS);
  const key = `${dir}\0${localBase}`;
  try {
    let localToken = await readTrimmed(join(dir, "bridge-token"));
    let fromFile = Boolean(localToken);
    if (!localToken) {
      localToken = await fetchLocalToken(localBase, probeSignal);
    }
    if (!localToken) return undefined;
    const queryWorkspace = (bearer: string) =>
      fetch(`${localBase}/api/v1/mail/archive-operations/workspace`, {
        method: "GET",
        headers: { Authorization: `Bearer ${bearer}` },
        signal: probeSignal,
      });
    let response = await queryWorkspace(localToken);
    if (response.status === 401 && fromFile) {
      const refreshed = await fetchLocalToken(localBase, probeSignal);
      if (!refreshed || refreshed === localToken) return undefined;
      localToken = refreshed;
      fromFile = false;
      response = await queryWorkspace(localToken);
    }
    if (!response.ok) return undefined;
    const body = (await response.json()) as {
      workspace?: { workspace_id?: unknown; recovery_generation?: unknown };
    };
    const workspaceId = body?.workspace?.workspace_id;
    const recoveryGeneration = body?.workspace?.recovery_generation;
    if (workspaceId === selected.workspaceId && recoveryGeneration === selected.recoveryGeneration) {
      cachedToken = { key, value: localToken };
      return { workspace_id: workspaceId, recovery_generation: recoveryGeneration };
    }
    return undefined;
  } catch {
    return undefined;
  }
}

async function awaitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return await promise;
  signal.throwIfAborted();
  return await new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException("The operation was aborted.", "AbortError"));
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

async function createInitialSession(): Promise<PinnedSession> {
  const dir = dataDirectory();
  const state = await readConnectionState(dir);
  const fingerprint = connectionFingerprint(state);
  let target: BridgeTarget;
  if (state.selected) {
    const port = await readLocalPort(dir);
    const localBase = port !== undefined ? `http://127.0.0.1:${port}` : undefined;
    const matchedWorkspace = localBase ? await matchOwnHostLocalBridge(dir, localBase, state.selected) : undefined;
    if (localBase && matchedWorkspace) {
      target = { kind: "local", ownHost: true, base: localBase, workspace: matchedWorkspace };
    } else {
      target = {
        kind: "remote",
        base: state.selected.origin,
        bearer: `${state.selected.clientId}:${state.selected.mailSecret}`,
        selected: state.selected,
        webEnabled: false,
      };
    }
  } else {
    target = {
      kind: "local",
      ownHost: false,
      base: await resolveUnpairedLocalBase(dir),
    };
  }
  const after = await readConnectionState(dir);
  if (dataDirectory() !== dir || connectionFingerprint(after) !== fingerprint) {
    throw new BridgeError(SELECTION_CHANGED_MESSAGE, undefined, "selection_changed", target.kind === "remote");
  }
  const session: PinnedSession = { dataDir: dir, fingerprint, target };
  pinnedSession = session;
  return session;
}

async function resolveSession(signal?: AbortSignal): Promise<PinnedSession> {
  signal?.throwIfAborted();
  if (!pinnedSession) {
    if (!pendingSession) {
      const resolving = createInitialSession();
      pendingSession = resolving;
      resolving.then(
        () => {
          if (pendingSession === resolving) pendingSession = undefined;
        },
        () => {
          if (pendingSession === resolving) pendingSession = undefined;
        },
      );
    }
    return await awaitWithSignal(pendingSession, signal);
  }
  const dir = dataDirectory();
  const state = await readConnectionState(dir);
  signal?.throwIfAborted();
  const fingerprint = connectionFingerprint(state);
  if (pinnedSession.dataDir !== dir || pinnedSession.fingerprint !== fingerprint) {
    throw new BridgeError(
      SELECTION_CHANGED_MESSAGE,
      undefined,
      "selection_changed",
      pinnedSession.target.kind === "remote",
    );
  }
  return pinnedSession;
}

function remoteUnreachableMessage(base: string): string {
  return `Could not reach the remote mxr host at ${base}. Check your connection or run \`mxr connect\`.`;
}

async function remoteFailureError(response: Response, base: string): Promise<BridgeError> {
  if (response.status === 401) {
    return new BridgeError(REMOTE_UNAUTHORIZED_MESSAGE, 401, "remote_unauthorized", true);
  }
  const detail = await readErrorPayload(response);
  if (response.status === 403) {
    return new BridgeError(
      detail.message ?? "The remote mxr host refused this request. Check the gateway origin configuration on the host.",
      403,
      detail.code ?? "remote_forbidden",
      true,
    );
  }
  if (response.status === 503) {
    return new BridgeError(detail.message ?? REMOTE_STOPPING_MESSAGE, 503, detail.code ?? "remote_stopping", true);
  }
  if (response.status === 404 && !detail.structured) {
    return new BridgeError(
      `The remote mxr gateway at ${base} is not serving the HTTP mail API. Upgrade the host or restart \`mxr serve\` with \`--public-origin ${base}\`.`,
      404,
      "remote_http_unavailable",
      true,
    );
  }
  return new BridgeError(
    detail.message ?? `mxr answered ${response.status}`,
    response.status,
    detail.code ?? "remote_error",
    true,
  );
}

async function verifyRemoteTarget(target: Extract<BridgeTarget, { kind: "remote" }>): Promise<void> {
  const { selected } = target;
  const headers = { Authorization: `Bearer ${target.bearer}` };
  const readyResponse = await send(
    `${target.base}/api/v1/remote/ready`,
    { method: "GET", headers },
    remoteUnreachableMessage(target.base),
    true,
  );
  if (readyResponse.ok) {
    let rawBody: unknown;
    try {
      rawBody = await readyResponse.json();
    } catch {
      throw new BridgeError(
        `The remote mxr host at ${target.base} returned an invalid readiness response. Upgrade host and client to compatible mxr versions.`,
        readyResponse.status,
        "remote_incompatible",
        true,
      );
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      throw new BridgeError(
        `The remote mxr host at ${target.base} returned an incompatible readiness response. Upgrade host and client to compatible mxr versions.`,
        readyResponse.status,
        "remote_incompatible",
        true,
      );
    }
    const body = rawBody as {
      protocol_version?: unknown;
      host_id?: unknown;
      client_id?: unknown;
      accepting_mail?: unknown;
      capabilities?: unknown;
      web_enabled?: unknown;
      workspace?: { workspace_id?: unknown; recovery_generation?: unknown };
    };
    if (typeof body.protocol_version !== "number" || !Number.isInteger(body.protocol_version)) {
      throw new BridgeError(
        `The remote mxr host at ${target.base} returned an incompatible readiness response. Upgrade host and client to compatible mxr versions.`,
        readyResponse.status,
        "remote_incompatible",
        true,
      );
    }
    if (body.accepting_mail === false) {
      throw new BridgeError(REMOTE_STOPPING_MESSAGE, 503, "remote_stopping", true);
    }
    const capabilitiesMatch =
      Array.isArray(body.capabilities) &&
      selected.capabilities.every((grant) => (body.capabilities as unknown[]).includes(grant));
    const identityMatches =
      body.client_id === selected.clientId &&
      capabilitiesMatch &&
      (!selected.hostId ||
        (body.host_id === selected.hostId &&
          body.workspace?.workspace_id === selected.workspaceId &&
          body.workspace?.recovery_generation === selected.recoveryGeneration));
    if (!identityMatches) {
      throw new BridgeError(REMOTE_MISMATCH_MESSAGE, 409, "remote_mismatch", true);
    }
    target.webEnabled = body.web_enabled !== false;
    return;
  }
  if (readyResponse.status !== 404) {
    throw await remoteFailureError(readyResponse, target.base);
  }
  const workspaceResponse = await send(
    `${target.base}/api/v1/mail/archive-operations/workspace`,
    { method: "GET", headers },
    remoteUnreachableMessage(target.base),
    true,
  );
  if (!workspaceResponse.ok) {
    throw await remoteFailureError(workspaceResponse, target.base);
  }
  if (selected.workspaceId) {
    let rawBody: unknown;
    try {
      rawBody = await workspaceResponse.json();
    } catch {
      throw new BridgeError(REMOTE_MISMATCH_MESSAGE, 409, "remote_mismatch", true);
    }
    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      throw new BridgeError(REMOTE_MISMATCH_MESSAGE, 409, "remote_mismatch", true);
    }
    const body = rawBody as {
      workspace?: { workspace_id?: unknown; recovery_generation?: unknown };
    };
    if (
      body.workspace?.workspace_id !== selected.workspaceId ||
      (selected.recoveryGeneration && body.workspace?.recovery_generation !== selected.recoveryGeneration)
    ) {
      throw new BridgeError(REMOTE_MISMATCH_MESSAGE, 409, "remote_mismatch", true);
    }
  }
  target.webEnabled = true;
}

async function ensureRemoteVerified(session: PinnedSession, signal?: AbortSignal): Promise<void> {
  if (session.target.kind !== "remote") return;
  signal?.throwIfAborted();
  if (!session.remoteVerified) {
    const verification = verifyRemoteTarget(session.target);
    session.remoteVerified = verification;
    verification.catch(() => {
      if (session.remoteVerified === verification) {
        session.remoteVerified = undefined;
      }
    });
  }
  await awaitWithSignal(session.remoteVerified, signal);
}

export async function bridgeBase(): Promise<string> {
  return (await resolveSession()).target.base;
}

export async function webBase(): Promise<string | undefined> {
  const session = await resolveSession();
  const { target } = session;
  if (target.kind === "remote") {
    await ensureRemoteVerified(session);
    return target.webEnabled ? target.base : undefined;
  }
  return target.base.replace("127.0.0.1", "mxr.localhost");
}

async function token(
  dir: string,
  base: string,
  unreachableMessage?: string,
  signal?: AbortSignal,
  rejected?: string,
): Promise<string> {
  const key = `${dir}\0${base}`;
  if (cachedToken && cachedToken.key === key && cachedToken.value !== rejected) {
    return cachedToken.value;
  }
  const fromFile = await readTrimmed(join(dir, "bridge-token"));
  if (fromFile && fromFile !== rejected) {
    cachedToken = { key, value: fromFile };
    return fromFile;
  }
  const response = await send(`${base}/api/v1/auth/local-token`, { method: "GET", signal }, unreachableMessage, false);
  if (!response.ok) {
    cachedToken = undefined;
    throw new BridgeError(
      "mxr rejected the bridge token and did not hand over a new one. Check the data directory in this extension's preferences.",
      response.status,
    );
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new BridgeError("mxr returned an empty bridge token.");
  cachedToken = { key, value: body.token };
  return body.token;
}

async function send(url: string, init: RequestInit, unreachableMessage?: string, remote = false): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch (error) {
    init.signal?.throwIfAborted();
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new BridgeTimeoutError(remote);
    }
    throw new BridgeError(
      unreachableMessage ?? "mxr is not running. Start it with `mxr daemon` or open the mxr app.",
      undefined,
      remote ? "remote_unreachable" : "local_unreachable",
      remote,
    );
  }
}

function hasWorkspaceHeader(headers?: Record<string, string>): boolean {
  if (!headers) return false;
  return Object.keys(headers).some((name) => name.toLowerCase() === "x-mxr-workspace");
}

export interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const session = await resolveSession(options.signal);
  const { target } = session;
  const unreachableMessage =
    target.kind === "remote"
      ? remoteUnreachableMessage(target.base)
      : target.ownHost
        ? OWN_HOST_UNAVAILABLE_MESSAGE
        : undefined;
  const ownHostHeaders: Record<string, string> =
    target.kind === "local" && target.ownHost && !hasWorkspaceHeader(options.headers)
      ? { "x-mxr-workspace": JSON.stringify(target.workspace) }
      : {};
  const attempt = async (bearer: string) =>
    send(
      `${target.base}${path}`,
      {
        method: options.method ?? (options.body === undefined ? "GET" : "POST"),
        headers: {
          Authorization: `Bearer ${bearer}`,
          ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
          ...ownHostHeaders,
          ...options.headers,
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
      },
      unreachableMessage,
      target.kind === "remote",
    );
  if (target.kind === "remote") {
    await ensureRemoteVerified(session, options.signal);
    await resolveSession(options.signal);
    const response = await attempt(target.bearer);
    if (!response.ok) throw await remoteFailureError(response, target.base);
    return (await response.json()) as T;
  }
  const first = await token(session.dataDir, target.base, unreachableMessage, options.signal);
  let response = await attempt(first);
  if (response.status === 401) {
    response = await attempt(await token(session.dataDir, target.base, unreachableMessage, options.signal, first));
  }
  if (!response.ok) throw new BridgeError(await failure(response), response.status);
  return (await response.json()) as T;
}

async function readErrorPayload(response: Response): Promise<{ message?: string; code?: string; structured: boolean }> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as { error?: unknown; message?: unknown; code?: unknown };
    const message =
      typeof body?.error === "string" && body.error.trim()
        ? body.error.trim()
        : typeof body?.message === "string" && body.message.trim()
          ? body.message.trim()
          : undefined;
    const code = typeof body?.code === "string" && body.code.trim() ? body.code.trim() : undefined;
    return { message, code, structured: message !== undefined || code !== undefined };
  } catch {
    const trimmed = text.trim();
    return { message: trimmed || undefined, structured: false };
  }
}

async function failure(response: Response): Promise<string> {
  const detail = await readErrorPayload(response);
  return detail.message ?? `mxr answered ${response.status}`;
}

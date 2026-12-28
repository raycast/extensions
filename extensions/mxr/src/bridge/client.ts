import { getPreferenceValues } from "@raycast/api";
import { homedir } from "node:os";
import { join } from "node:path";

import {
  isBridgeNetworkError,
  isBridgeRequestError,
  isBridgeTimeoutError,
  isMxrConnectionError,
  isMxrError,
  sameWorkspaceOwner,
  type BridgeRequestError,
  type MxrClient,
  type MxrConnectionError,
  type MxrError,
} from "mxr-sdk";
import { connectMxr, type MxrConnection } from "mxr-sdk/node";

const CLIENT_OPTIONS = { timeoutMs: 20_000, retry: { maxRetries: 0 } };

const LOCAL_UNREACHABLE_MESSAGE = "mxr is not running. Start it with `mxr daemon` or open the mxr app.";

const LOCAL_UNAUTHORIZED_MESSAGE =
  "mxr rejected the bridge token and did not hand over a new one. Check the data directory in this extension's preferences.";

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
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "BridgeError";
  }
}

interface Session {
  dataDirectory: string;
  connection: MxrConnection;
}

let pinnedSession: Session | undefined;
let pendingSession: Promise<Session> | undefined;

export function resetSessionTarget(): void {
  pinnedSession = undefined;
  pendingSession = undefined;
}

function chosenDirectory(): string {
  const { dataDirectory } = getPreferenceValues<Preferences>();
  return dataDirectory?.trim() || process.env.MXR_CONFIG_DIR?.trim() || "";
}

function currentDirectory(): string {
  return chosenDirectory() || join(homedir(), "Library", "Application Support", "mxr");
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

async function openSession(): Promise<Session> {
  const dataDirectory = currentDirectory();
  try {
    const connection = await connectMxr({
      ...CLIENT_OPTIONS,
      configDir: dataDirectory,
      env: {},
      platform: "darwin",
    });
    return { dataDirectory, connection };
  } catch (error) {
    throw isMxrConnectionError(error) ? connectionFailure(error) : error;
  }
}

function startSession(): Promise<Session> {
  const opening = openSession();
  pendingSession = opening;
  opening.then(
    (session) => {
      if (pendingSession !== opening) return;
      pinnedSession = session;
      pendingSession = undefined;
    },
    () => {
      if (pendingSession === opening) pendingSession = undefined;
    },
  );
  return opening;
}

async function resolveSession(signal?: AbortSignal): Promise<Session> {
  signal?.throwIfAborted();
  const session = pinnedSession ?? (await awaitWithSignal(pendingSession ?? startSession(), signal));
  if (session.dataDirectory !== currentDirectory()) {
    throw selectionChanged(session.connection.kind === "remote");
  }
  return session;
}

function selectionChanged(remote: boolean, cause?: unknown): BridgeError {
  return new BridgeError(SELECTION_CHANGED_MESSAGE, undefined, "selection_changed", remote, {
    cause,
  });
}

function remoteFailure(error: BridgeRequestError, base: string): BridgeError {
  const { status } = error;
  const fail = (message: string, code: string) => new BridgeError(message, status, code, true, { cause: error });
  if (status === 401) return fail(REMOTE_UNAUTHORIZED_MESSAGE, "remote_unauthorized");
  if (status === 404 && !error.payload) {
    return fail(
      `The remote mxr gateway at ${base} is not serving the HTTP mail API. Upgrade the host or restart \`mxr serve\` with \`--public-origin ${base}\`.`,
      "remote_http_unavailable",
    );
  }
  if (status === 403) {
    return fail(
      error.payload
        ? error.message
        : "The remote mxr host refused this request. Check the gateway origin configuration on the host.",
      error.code ?? "remote_forbidden",
    );
  }
  if (status === 503) {
    return fail(error.payload ? error.message : REMOTE_STOPPING_MESSAGE, error.code ?? "remote_stopping");
  }
  return fail(error.message, error.code ?? "remote_error");
}

interface FailedTarget {
  remote: boolean;
  ownHost: boolean;
  baseUrl: string;
}

function connectionFailure(error: MxrConnectionError): BridgeError {
  const { cause, baseUrl = "" } = error;
  const remote = error.target === "remote";
  if (isBridgeRequestError(cause) || isBridgeNetworkError(cause) || isBridgeTimeoutError(cause)) {
    return bridgeFailure(cause, { remote, ownHost: false, baseUrl });
  }
  const fail = (message: string, status?: number, code: string = error.code) =>
    new BridgeError(message, status, code, remote, { cause: error });
  switch (error.code) {
    case "selection_changed":
      return selectionChanged(remote, error);
    case "bridge_port_not_found":
      if (!chosenDirectory()) return fail(LOCAL_UNREACHABLE_MESSAGE, undefined, "local_unreachable");
      return fail(
        "Check the mxr data folder in Raycast settings or MXR_CONFIG_DIR and start mxr for that profile.",
        undefined,
        "invalid_data_directory",
      );
    case "remote_stopping":
      return fail(REMOTE_STOPPING_MESSAGE, 503);
    case "remote_mismatch":
      return fail(REMOTE_MISMATCH_MESSAGE, 409);
    default:
      return fail(error.message);
  }
}

function requestFailure(error: unknown, connection: MxrConnection): unknown {
  if (!isMxrError(error)) return error;
  if (isMxrConnectionError(error)) return connectionFailure(error);
  const { kind, ownHost, baseUrl, workspace } = connection;
  const remote = kind === "remote";
  if (
    isBridgeRequestError(error) &&
    error.code === "workspace_conflict" &&
    error.workspace &&
    !sameWorkspaceOwner(error.workspace, workspace)
  ) {
    return selectionChanged(remote, error);
  }
  return bridgeFailure(error, { remote, ownHost, baseUrl });
}

function bridgeFailure(error: MxrError, { remote, ownHost, baseUrl }: FailedTarget): BridgeError {
  if (isBridgeTimeoutError(error)) {
    return new BridgeError(
      remote
        ? "The remote mxr host took too long to answer. Check the host or retry."
        : "mxr took too long to answer. Is a sync or reindex running?",
      undefined,
      "timeout",
      remote,
      { cause: error },
    );
  }
  if (isBridgeNetworkError(error)) {
    const message = remote
      ? `Could not reach the remote mxr host at ${baseUrl}. Check your connection or run \`mxr connect\`.`
      : ownHost
        ? OWN_HOST_UNAVAILABLE_MESSAGE
        : LOCAL_UNREACHABLE_MESSAGE;
    return new BridgeError(message, undefined, remote ? "remote_unreachable" : "local_unreachable", remote, {
      cause: error,
    });
  }
  if (isBridgeRequestError(error)) {
    if (remote) return remoteFailure(error, baseUrl);
    return new BridgeError(
      error.status === 401 ? LOCAL_UNAUTHORIZED_MESSAGE : error.message,
      error.status,
      error.code,
      false,
      { cause: error },
    );
  }
  return new BridgeError(error.message, undefined, error.code, remote, { cause: error });
}

export async function webBase(): Promise<string | undefined> {
  const { connection } = await resolveSession();
  try {
    await connection.assertCurrent();
  } catch (error) {
    throw requestFailure(error, connection);
  }
  return connection.webUrl;
}

export async function bridge<T>(run: (mxr: MxrClient<true>) => Promise<T>, signal?: AbortSignal): Promise<T> {
  const { connection } = await resolveSession(signal);
  try {
    return await run(connection.client);
  } catch (error) {
    throw requestFailure(error, connection);
  }
}

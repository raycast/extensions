import * as os from "node:os";
import { sendRequest } from "./client.ts";
import type { ClientResult } from "./client.ts";
import { connect } from "./connect.ts";
import type { ConnectOutcome } from "./connect.ts";
import { launchAppInBackground } from "./launcher.ts";
import type { VoyagerAddress } from "./address.ts";
import { PROTOCOL_VERSION } from "./protocol.ts";
import type { Envelope, OpenResult, RequestParams, RequestType } from "./protocol.ts";
import { checkCompatibility } from "./status.ts";

/** Failures the UI distinguishes for display. Never carries raw error strings. */
export type BridgeFailure =
  | { kind: "unreachable" }
  | { kind: "setup_required" }
  | { kind: "update_app" }
  | { kind: "update_extension" }
  | {
      kind:
        | "location_unavailable"
        | "location_permission_denied"
        | "location_offline"
        | "drive_disconnected"
        | "full_disk_access_required"
        | "timed_out";
    }
  | { kind: "stale_target" }
  | { kind: "failed"; retryable: boolean };

export type FolderFailure = { kind: "folder_missing" | "folder_load_failed" | "folder_timed_out" };

export type BridgeOutcome<T> =
  | { kind: "ok"; value: T }
  | { kind: "empty" }
  /** folder.list or work_item.open reported the target as missing */
  | { kind: "target_missing" }
  /** folder.list or work_item.open reported an open or access failure */
  | { kind: "open_failed" }
  | BridgeFailure;

export type BridgeDeps = {
  send: (type: RequestType, params: RequestParams) => Promise<ClientResult>;
  connect: () => Promise<ConnectOutcome>;
};

/** Maps one response to a UI outcome. An undefined parse means the extension cannot interpret the response. */
export function classifyResponse<T>(
  envelope: Envelope,
  parse: (body: Record<string, unknown>) => T | undefined,
): BridgeOutcome<T> {
  const code = envelope.error?.code;
  const retryable = envelope.error?.retryable === true;
  switch (envelope.status) {
    case "ok": {
      const value = parse(envelope.body);
      return value === undefined ? { kind: "update_extension" } : { kind: "ok", value };
    }
    case "empty":
      return { kind: "empty" };
    case "unavailable":
      return code === "setup_required" ? { kind: "setup_required" } : { kind: "failed", retryable: true };
    case "rejected":
      if (code === "protocol_mismatch") {
        return { kind: envelope.protocolVersion > PROTOCOL_VERSION ? "update_extension" : "update_app" };
      }
      return code === "unsupported_request" ? { kind: "update_app" } : { kind: "failed", retryable: false };
    case "error":
      if (code === "target_missing") return { kind: "target_missing" };
      if (code === "open_failed") return { kind: "open_failed" };
      if (
        code === "location_unavailable" ||
        code === "location_permission_denied" ||
        code === "location_offline" ||
        code === "drive_disconnected" ||
        code === "full_disk_access_required" ||
        code === "timed_out" ||
        code === "stale_target"
      ) {
        return { kind: code };
      }
      return { kind: "failed", retryable };
  }
}

function classifyTransport<T>(result: ClientResult, parse: (body: Record<string, unknown>) => T | undefined) {
  switch (result.kind) {
    case "response":
      return classifyResponse(result.envelope, parse);
    case "no_socket":
      return { kind: "unreachable" } as const;
    case "malformed":
      return { kind: "update_extension" } as const;
    case "timeout":
      return { kind: "timed_out" } as const;
    case "oversize":
    case "io_error":
      return { kind: "failed", retryable: false } as const;
  }
}

/**
 * Establishes the connection, checks compatibility, then sends one request.
 * If the app quit right before the request, the connection flow runs once more.
 */
export async function callBridge<T>(
  type: RequestType,
  params: RequestParams,
  parse: (body: Record<string, unknown>) => T | undefined,
  deps: BridgeDeps,
): Promise<BridgeOutcome<T>> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const connection = await deps.connect();
    if (connection.kind !== "ready") return connection;

    const compatibility = checkCompatibility(connection.hello, [type]);
    if (compatibility !== "ok") return { kind: compatibility };

    const result = await deps.send(type, params);
    if (result.kind === "no_socket" && attempt === 0) continue;
    return classifyTransport(result, parse);
  }
  return { kind: "unreachable" };
}

const HELLO_TIMEOUT_MS = 5_000;

const LISTING_REQUESTS: readonly RequestType[] = ["folder.list", "collection.list_entries"];

/** Default dependencies bound to the real socket and process launcher. Listings follow the extension's hidden-items preference. */
export function defaultDeps(address: VoyagerAddress, listing: { showHidden: boolean }): BridgeDeps {
  return {
    send: (type, params) =>
      sendRequest(
        address.socketPath,
        type,
        LISTING_REQUESTS.includes(type) ? { ...params, show_hidden: listing.showHidden } : params,
      ),
    connect: () =>
      connect({
        probe: () => sendRequest(address.socketPath, "hello", {}, { timeoutMs: HELLO_TIMEOUT_MS }),
        launch: () => launchAppInBackground(address),
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
        now: () => Date.now(),
      }),
  };
}

export function homeDirectory(): string {
  return os.homedir();
}

export type OpenDecision = { kind: "opened" } | { kind: "target_missing" } | { kind: "open_failed" } | BridgeFailure;

/** Folds a work_item.open result into one UI action. Missing targets and open failures are treated the same regardless of response shape. */
export function decideOpen(outcome: BridgeOutcome<OpenResult>): OpenDecision {
  if (outcome.kind === "ok") return { kind: outcome.value };
  if (outcome.kind === "empty") return { kind: "open_failed" };
  return outcome;
}

/** Picks the failures that should show an informational view instead of a list. */
export function asFailure<T>(outcome: BridgeOutcome<T> | undefined): BridgeFailure | undefined {
  switch (outcome?.kind) {
    case "ok":
    case "empty":
    case "target_missing":
    case "open_failed":
    case undefined:
      return undefined;
    default:
      return outcome;
  }
}

export function asFolderFailure<T>(outcome: BridgeOutcome<T>): BridgeFailure | FolderFailure | undefined {
  switch (outcome.kind) {
    case "target_missing":
      return { kind: "folder_missing" };
    case "open_failed":
    case "failed":
      return { kind: "folder_load_failed" };
    case "timed_out":
      return { kind: "folder_timed_out" };
    default:
      return asFailure(outcome);
  }
}

import { OpenCode, type JsonValue, type OpenCodeClient } from "@opencode/client";
import {
  BRIDGE_PLUGIN_VERSION,
  BRIDGE_RPC_ID,
  type BridgePingOutput,
  type GetPendingCallsOutput,
  type PrepareTurnInput,
  type PrepareTurnOutput,
  type SubmitToolResultsInput,
  type SubmitToolResultsOutput,
} from "./bridge-plugin.ts";
import { isRpcUnavailableError, isTransientTransportError } from "./errors.ts";
import type { ServiceConnection } from "./service.ts";

export type { OpenCodeClient };

export type BridgeReadyResult = { ready: true; version: number } | { ready: false; reason: string };

export interface BridgeRpcClient {
  ping(): Promise<BridgePingOutput>;
  waitForReady(timeoutMs?: number): Promise<BridgeReadyResult>;
  prepareTurn(input: PrepareTurnInput): Promise<PrepareTurnOutput>;
  getPendingCalls(sessionID: string): Promise<GetPendingCallsOutput>;
  submitToolResults(input: SubmitToolResultsInput): Promise<SubmitToolResultsOutput>;
  cancelPending(sessionID: string, reason?: string): Promise<{ ok: boolean }>;
  cleanupSession(sessionID: string): Promise<{ ok: boolean }>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Creates a Promise-based OpenCode client configured for the discovered or custom service connection.
 */
export function createOpenCodeClient(connection: ServiceConnection): OpenCodeClient {
  return OpenCode.make({
    baseUrl: connection.endpoint.url,
    headers: connection.headers,
  });
}

/**
 * Creates a typed RPC wrapper around the isolated Raycast bridge plugin for a workspace directory.
 */
export function createBridgeRpcClient(client: OpenCodeClient, workspaceDir: string): BridgeRpcClient {
  const location = { directory: workspaceDir };

  async function callRpc<T>(method: string, input: JsonValue): Promise<T> {
    const res = await client.rpc.call({
      rpcID: BRIDGE_RPC_ID,
      method,
      location,
      input,
    });
    return res.output as T;
  }

  async function ping(): Promise<BridgePingOutput> {
    return callRpc<BridgePingOutput>("ping", {});
  }

  return {
    ping,
    async waitForReady(timeoutMs = 30_000): Promise<BridgeReadyResult> {
      const deadline = Date.now() + timeoutMs;
      let evictedForUpgrade = false;
      while (true) {
        try {
          const res = await ping();
          if (res.version !== BRIDGE_PLUGIN_VERSION) {
            if (Date.now() < deadline) {
              if (!evictedForUpgrade) {
                evictedForUpgrade = true;
                await client.debug.location.evict({ location }).catch(() => {});
              }
              await delay(250);
              continue;
            }
            return {
              ready: false,
              reason: `Bridge plugin version mismatch (expected ${BRIDGE_PLUGIN_VERSION}, got ${res.version}).`,
            };
          }
          return { ready: true, version: res.version };
        } catch (err) {
          if ((isRpcUnavailableError(err) || isTransientTransportError(err)) && Date.now() < deadline) {
            await delay(250);
            continue;
          }
          return {
            ready: false,
            reason: isRpcUnavailableError(err)
              ? "The OpenCode Raycast bridge plugin is not loaded in this workspace."
              : err instanceof Error
                ? err.message
                : String(err),
          };
        }
      }
    },
    prepareTurn(input: PrepareTurnInput): Promise<PrepareTurnOutput> {
      return callRpc<PrepareTurnOutput>("prepareTurn", input as unknown as JsonValue);
    },
    getPendingCalls(sessionID: string): Promise<GetPendingCallsOutput> {
      return callRpc<GetPendingCallsOutput>("getPendingCalls", { sessionID });
    },
    submitToolResults(input: SubmitToolResultsInput): Promise<SubmitToolResultsOutput> {
      return callRpc<SubmitToolResultsOutput>("submitToolResults", input as unknown as JsonValue);
    },
    cancelPending(sessionID: string, reason?: string): Promise<{ ok: boolean }> {
      return callRpc<{ ok: boolean }>("cancelPending", reason !== undefined ? { sessionID, reason } : { sessionID });
    },
    cleanupSession(sessionID: string): Promise<{ ok: boolean }> {
      return callRpc<{ ok: boolean }>("cleanupSession", { sessionID });
    },
  };
}

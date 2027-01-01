import type { ClientResult } from "./client.ts";
import { parseHello, PROTOCOL_VERSION } from "./protocol.ts";
import type { HelloInfo } from "./protocol.ts";

export const CONNECT_TIMEOUT_MS = 15_000;
export const CONNECT_POLL_INTERVAL_MS = 250;

export type ConnectDeps = {
  /** Sends one hello request. */
  probe: () => Promise<ClientResult>;
  /** Launches the app. Returns false when the launch fails. */
  launch: () => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  timeoutMs?: number;
  intervalMs?: number;
};

export type ConnectOutcome =
  | { kind: "ready"; hello: HelloInfo }
  | { kind: "unreachable" }
  | { kind: "setup_required" }
  | { kind: "update_app" }
  | { kind: "update_extension" };

type ProbeStep = { done: ConnectOutcome } | { retry: true };

function interpretProbe(result: ClientResult): ProbeStep {
  switch (result.kind) {
    case "response": {
      const { envelope } = result;
      if (envelope.status === "ok") {
        const hello = parseHello(envelope);
        return { done: hello ? { kind: "ready", hello } : { kind: "update_extension" } };
      }
      const code = envelope.error?.code;
      if (envelope.status === "unavailable" && code === "setup_required") return { done: { kind: "setup_required" } };
      if (code === "protocol_mismatch") {
        return {
          done: { kind: envelope.protocolVersion > PROTOCOL_VERSION ? "update_extension" : "update_app" },
        };
      }
      if (code === "unsupported_request") return { done: { kind: "update_app" } };
      return { retry: true };
    }
    case "malformed":
    case "oversize":
      return { done: { kind: "update_extension" } };
    default:
      return { retry: true };
  }
}

/**
 * Waits for the app to be reachable. The listener starts with the app, so when
 * the socket answers we are connected. When no socket exists the app is not
 * running: launch it once, then poll until it is ready or the timeout hits.
 */
export async function connect(deps: ConnectDeps): Promise<ConnectOutcome> {
  const timeoutMs = deps.timeoutMs ?? CONNECT_TIMEOUT_MS;
  const intervalMs = deps.intervalMs ?? CONNECT_POLL_INTERVAL_MS;
  const startedAt = deps.now();
  let launched = false;

  for (;;) {
    const result = await deps.probe();
    const step = interpretProbe(result);
    if ("done" in step) return step.done;

    if (!launched && result.kind === "no_socket") {
      launched = true;
      if (!(await deps.launch())) return { kind: "unreachable" };
    }
    if (deps.now() - startedAt >= timeoutMs) return { kind: "unreachable" };
    await deps.sleep(intervalMs);
  }
}

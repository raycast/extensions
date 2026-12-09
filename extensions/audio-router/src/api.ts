// Client for the AudioRouter helper's socket API. The contract is docs/api.md; the types below are copied from it.
//
// Deliberately imports only Node built-ins (no @raycast/api), so `node --test` can exercise it against a fake server
// without Raycast. Plain TypeScript only (no enums, no parameter properties): Node runs the tests by stripping types.

import { execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

// MARK: - Types (docs/api.md ▸ TypeScript types)

export type Permission = "granted" | "denied" | "notDetermined" | "unknown";
export type RuleStatus = "active" | "waiting-for-app" | "device-missing" | "no-permission" | "error" | "pending";
export type Transport =
  | "built-in"
  | "usb"
  | "bluetooth"
  | "bluetooth-le"
  | "hdmi"
  | "displayport"
  | "airplay"
  | "thunderbolt"
  | "virtual"
  | "aggregate"
  | "other";

export interface Device {
  uid: string;
  name: string;
  transport: Transport;
  isDefault: boolean;
}

export interface App {
  bundleId: string;
  name: string;
  isPlaying: boolean;
}

export interface Rule {
  bundleId: string;
  appName?: string;
  /** The rule's fixed device; absent for a rule that follows the system default. */
  deviceUID?: string;
  followsSystemDefault: boolean;
  /** Where it routes right now (for a default-following rule: the current default); absent if not connected. */
  deviceName?: string;
  /** 0…1 (1 = unchanged). Perceptual: 0.5 sounds about half as loud. Kept while muted. */
  volume: number;
  /** Silenced; independent of `volume`, so unmuting brings the same level back. */
  muted: boolean;
  status: RuleStatus;
  error?: string;
}

/** The default output's own volume and mute: what the macOS slider and volume keys change. */
export interface SystemVolume {
  deviceUID: string;
  deviceName: string;
  /** 0…1; absent if the device has no volume control (often HDMI/DisplayPort). */
  volume?: number;
  /** Absent if the device can't mute. */
  muted?: boolean;
}

export interface State {
  version: string;
  permission: Permission;
  devices: Device[];
  apps: App[];
  rules: Rule[];
  /** Absent if there's no default output. */
  systemVolume?: SystemVolume;
}

/**
 * Every field is optional: what's left out keeps its current value. A new rule needs an output: `deviceUID` or
 * `followsSystemDefault: true`, not both.
 */
export interface PutRuleBody {
  deviceUID?: string;
  followsSystemDefault?: boolean;
  appName?: string;
  /** 0…1; out of range is refused (`invalid_volume`). */
  volume?: number;
  /** Independent of `volume`: setting one never changes the other. */
  muted?: boolean;
}

/** Both optional and independent. */
export interface PutSystemVolumeBody {
  volume?: number;
  muted?: boolean;
}

// MARK: - Errors

/** The helper isn't running: no socket file (ENOENT) or nobody listening on it (ECONNREFUSED, a stale file). */
export class HelperNotRunningError extends Error {
  constructor(cause?: unknown) {
    super("AudioRouter isn't running", { cause });
    this.name = "HelperNotRunningError";
  }
}

/** The helper answered with an error (docs/api.md ▸ Errors). `code` is stable; `message` is fit to show. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

// MARK: - Requests

export const HELPER_BUNDLE_ID = "com.tommyk.AudioRouter";
export const DEFAULT_SOCKET_PATH = path.join(os.homedir(), "Library", "Application Support", "AudioRouter", "ctl.sock");

export interface ClientOptions {
  /** Defaults to the helper's socket. Tests point this at a fake server. */
  socketPath?: string;
  /** Give up after this long. The helper answers in a few milliseconds; this only guards against a hung one. */
  timeoutMs?: number;
}

export function getState(options: ClientOptions = {}): Promise<State> {
  return request<State>("GET", "/v1/state", undefined, options);
}

export function putRule(bundleId: string, body: PutRuleBody, options: ClientOptions = {}): Promise<Rule> {
  return request<Rule>("PUT", `/v1/rules/${encodeURIComponent(bundleId)}`, body, options);
}

export async function deleteRule(bundleId: string, options: ClientOptions = {}): Promise<void> {
  await request<undefined>("DELETE", `/v1/rules/${encodeURIComponent(bundleId)}`, undefined, options);
}

export function putSystemVolume(body: PutSystemVolumeBody, options: ClientOptions = {}): Promise<SystemVolume> {
  return request<SystemVolume>("PUT", "/v1/system-volume", body, options);
}

/** Where scripts/install.sh puts the helper. */
export const INSTALLED_APP_PATH = "/Applications/AudioRouter.app";

/**
 * Launches the helper, then waits until its socket answers. The socket opens last in the helper's startup, so once
 * it answers, routes are already in place.
 *
 * Prefers the installed copy: development builds share the bundle ID, and `open -b` would pick any of them. Without
 * an installed copy, `open -b` lets LaunchServices find one.
 */
export async function startHelper(options: ClientOptions & { waitMs?: number } = {}): Promise<State> {
  const args = fs.existsSync(INSTALLED_APP_PATH) ? [INSTALLED_APP_PATH] : ["-b", HELPER_BUNDLE_ID];
  await new Promise<void>((resolve, reject) => {
    execFile("open", args, (error) =>
      error
        ? reject(new Error(`Couldn't launch AudioRouter. Install it with scripts/install.sh in the repo.`))
        : resolve(),
    );
  });

  const deadline = Date.now() + (options.waitMs ?? 5000);
  for (;;) {
    try {
      return await getState(options);
    } catch (error) {
      if (!(error instanceof HelperNotRunningError) || Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}

// MARK: - Live state (Server-Sent Events)

export interface StateSubscription {
  /** Stops listening and hangs up. */
  close(): void;
}

export interface SubscribeOptions extends ClientOptions {
  /** Delay before the first reconnect; doubles up to `maxRetryMs`, back to this after a good connection. */
  retryMs?: number;
  maxRetryMs?: number;
  /** No bytes for this long (the helper sends a keep-alive every 15 s) → the connection is dead: reconnect. */
  idleTimeoutMs?: number;
}

/**
 * Listens to `GET /v1/events` and calls `onState` with every state the helper sends: at once on connect, then after
 * each change. Reconnects by itself when the connection drops or the helper isn't running (yet), backing off up to
 * a few seconds, so starting AudioRouter while the list is open brings it to life.
 */
export function subscribeToState(onState: (state: State) => void, options: SubscribeOptions = {}): StateSubscription {
  const firstRetry = options.retryMs ?? 500;
  const maxRetry = options.maxRetryMs ?? 5000;
  let retry = firstRetry;
  let closed = false;
  let current: http.ClientRequest | undefined;
  let timer: NodeJS.Timeout | undefined;

  const reconnectLater = () => {
    if (closed || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      connect();
    }, retry);
    retry = Math.min(retry * 2, maxRetry);
  };

  const connect = () => {
    if (closed) return;
    const parser = new SSEParser();
    const req = http.request(
      {
        socketPath: options.socketPath ?? DEFAULT_SOCKET_PATH,
        path: "/v1/events",
        method: "GET",
        headers: { Accept: "text/event-stream" },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          res.on("end", reconnectLater);
          return;
        }
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          for (const event of parser.push(chunk)) {
            if (event.event !== "state") continue; // future event types: ignore, as docs/api.md asks
            try {
              onState(JSON.parse(event.data) as State);
              retry = firstRetry; // a good connection: next drop retries quickly again
            } catch {
              // a malformed event: skip it, the next one is a complete state anyway
            }
          }
        });
        res.on("end", reconnectLater); // the helper quit (or closed the stream)
        res.on("error", reconnectLater);
      },
    );
    // Socket idle (no event, no keep-alive) → treat as dead. Not a request timeout: a stream is meant to stay open.
    req.setTimeout(options.idleTimeoutMs ?? 45_000, () => req.destroy(new Error("event stream idle")));
    req.on("error", reconnectLater); // ENOENT/ECONNREFUSED while the helper isn't running, or the idle timeout
    req.end();
    current = req;
  };

  connect();
  return {
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      current?.destroy();
    },
  };
}

export interface ServerSentEvent {
  /** "message" when the event has no `event:` line, as the spec says. */
  event: string;
  data: string;
}

/**
 * Parses Server-Sent Events from text arriving in any chunks. The format
 * (https://html.spec.whatwg.org/multipage/server-sent-events.html): a blank line ends an event; "field: value" lines,
 * of which only `event` and `data` matter here; several data lines join with "\n"; lines starting with ':' are
 * comments (AudioRouter's keep-alives). Lines may end with \n or \r\n.
 */
export class SSEParser {
  private buffer = "";

  /** Feeds a chunk; returns the events it completed. A partial event waits for the next chunk. */
  push(chunk: string): ServerSentEvent[] {
    this.buffer += chunk;
    const events: ServerSentEvent[] = [];
    let end: number;
    // An event ends at a blank line: two line breaks in a row.
    while ((end = this.findEventEnd()) >= 0) {
      const block = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end).replace(/^(\r?\n){2}/, "");
      const event = parseBlock(block);
      if (event) events.push(event);
    }
    return events;
  }

  private findEventEnd(): number {
    const match = /\r?\n\r?\n/.exec(this.buffer);
    return match ? match.index : -1;
  }
}

/** One event's lines → the event, or undefined if it had no data (a comment-only block, like a keep-alive). */
function parseBlock(block: string): ServerSentEvent | undefined {
  let event = "message";
  const data: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line === "" || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  return data.length > 0 ? { event, data: data.join("\n") } : undefined;
}

/**
 * One HTTP request over the Unix socket. Resolves with the parsed JSON body (undefined for 204), rejects with
 * `HelperNotRunningError`, `ApiError`, or a plain `Error` for anything unexpected.
 */
function request<T>(method: string, urlPath: string, body: unknown, options: ClientOptions): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise<T>((resolve, reject) => {
    const req = http.request(
      {
        socketPath: options.socketPath ?? DEFAULT_SOCKET_PATH,
        path: urlPath,
        method,
        // Content-Length, never chunked: the helper refuses Transfer-Encoding (docs/api.md ▸ Conventions).
        headers: payload
          ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
          : undefined,
        timeout: options.timeoutMs ?? 3000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => {
          const status = res.statusCode ?? 0;
          const text = Buffer.concat(chunks).toString("utf8");
          let json: unknown;
          try {
            json = text ? JSON.parse(text) : undefined;
          } catch {
            reject(new Error(`AudioRouter sent invalid JSON (${status}): ${text.slice(0, 200)}`));
            return;
          }

          if (status >= 200 && status < 300) {
            resolve(json as T);
          } else {
            const detail = (json as { error?: { code?: string; message?: string } } | undefined)?.error;
            reject(new ApiError(status, detail?.code ?? "unknown", detail?.message ?? `HTTP ${status}`));
          }
        });
      },
    );

    req.on("timeout", () => req.destroy(new Error("AudioRouter didn't answer in time")));
    req.on("error", (error: NodeJS.ErrnoException) => {
      const notRunning = error.code === "ENOENT" || error.code === "ECONNREFUSED" || error.code === "ENOTSOCK";
      reject(notRunning ? new HelperNotRunningError(error) : error);
    });
    req.end(payload);
  });
}

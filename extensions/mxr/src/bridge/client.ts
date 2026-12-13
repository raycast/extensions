import { getPreferenceValues } from "@raycast/api";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const DEFAULT_PORT = 42829;
const TIMEOUT_MS = 20_000;

interface Preferences {
  dataDirectory?: string;
}

export class BridgeError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "BridgeError";
  }
}

export class BridgeTimeoutError extends BridgeError {
  constructor() {
    super("mxr took too long to answer. Is a sync or reindex running?");
    this.name = "BridgeTimeoutError";
  }
}

function dataDirectory(): string {
  const { dataDirectory } = getPreferenceValues<Preferences>();
  return dataDirectory?.trim() || join(homedir(), "Library", "Application Support", "mxr");
}

async function readTrimmed(path: string): Promise<string | undefined> {
  try {
    const text = (await readFile(path, "utf8")).trim();
    return text || undefined;
  } catch {
    return undefined;
  }
}

export async function bridgeBase(): Promise<string> {
  const value = await readTrimmed(join(dataDirectory(), "bridge-port"));
  const port = Number(value);
  if (value && /^\d+$/.test(value) && port > 0 && port <= 65535) {
    return `http://127.0.0.1:${port}`;
  }
  if (getPreferenceValues<Preferences>().dataDirectory?.trim()) {
    throw new BridgeError(
      "Check the mxr data folder in Raycast settings and start mxr for that profile.",
    );
  }
  return `http://127.0.0.1:${DEFAULT_PORT}`;
}

export async function webBase(): Promise<string> {
  return (await bridgeBase()).replace("127.0.0.1", "mxr.localhost");
}

let cachedToken: string | undefined;

async function token(base: string, signal?: AbortSignal, rejected?: string): Promise<string> {
  if (cachedToken && cachedToken !== rejected) return cachedToken;
  const fromFile = await readTrimmed(join(dataDirectory(), "bridge-token"));
  if (fromFile && fromFile !== rejected) return (cachedToken = fromFile);
  const response = await send(`${base}/api/v1/auth/local-token`, { method: "GET", signal });
  if (!response.ok) {
    cachedToken = undefined;
    throw new BridgeError(
      "mxr rejected the bridge token and did not hand over a new one. Check the data directory in this extension's preferences.",
      response.status,
    );
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new BridgeError("mxr returned an empty bridge token.");
  return (cachedToken = body.token);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch (error) {
    init.signal?.throwIfAborted();
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new BridgeTimeoutError();
    }
    throw new BridgeError("mxr is not running. Start it with `mxr daemon` or open the mxr app.");
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const base = await bridgeBase();
  const attempt = async (bearer: string) =>
    send(`${base}${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: {
        Authorization: `Bearer ${bearer}`,
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  const first = await token(base, options.signal);
  let response = await attempt(first);
  if (response.status === 401) response = await attempt(await token(base, options.signal, first));
  if (!response.ok) throw new BridgeError(await failure(response), response.status);
  return (await response.json()) as T;
}

async function failure(response: Response): Promise<string> {
  const text = await response.text();
  try {
    const body = JSON.parse(text) as { error?: string; message?: string };
    return body.error ?? body.message ?? `mxr answered ${response.status}`;
  } catch {
    return text.trim() || `mxr answered ${response.status}`;
  }
}

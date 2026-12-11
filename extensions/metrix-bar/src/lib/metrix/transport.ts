import { Buffer } from "node:buffer";
import { type IncomingMessage, request as httpRequest } from "node:http";
import { text } from "node:stream/consumers";

import { mapStatusError, MetrixError } from "./errors";
import type { ConnectionPreferences } from "./schemas";

export const LOCAL_TIMEOUT_MS = 5_000;
export const NETWORK_TIMEOUT_MS = 15_000;
export const REGISTRY_REFRESH_TIMEOUT_MS = 30_000;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean>;
  body?: unknown;
  expectedStatuses?: readonly number[];
  timeoutMs?: number;
  signal?: AbortSignal;
}

function endpointURL(raw: string, path: string, query?: Record<string, string | number | boolean>): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new MetrixError("configuration", "Enter the local API base URL from Metrix.Bar’s Agent settings.");
  }
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new MetrixError("configuration", "Use an HTTP loopback base URL, such as http://127.0.0.1:6387.");
  }
  url.pathname = path;
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

function validatedToken(raw: string): string {
  const token = raw.trim();
  if (!token || /[\r\n]/u.test(token)) {
    throw new MetrixError("configuration", "Enter the API token from Metrix.Bar’s Agent settings.");
  }
  return token;
}

export async function sendRequest(
  preferences: ConnectionPreferences,
  options: RequestOptions,
): Promise<{ status: number; body: string }> {
  const url = endpointURL(preferences.apiUrl, options.path, options.query);
  const token = validatedToken(preferences.apiToken);
  if (options.signal?.aborted) throw options.signal.reason;

  const timeout = AbortSignal.timeout(options.timeoutMs ?? LOCAL_TIMEOUT_MS);
  const requestSignal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  let payload: Buffer | undefined;
  if (options.body !== undefined) {
    payload = Buffer.from(JSON.stringify(options.body), "utf8");
    headers["Content-Type"] = "application/json";
    headers["Content-Length"] = String(payload.byteLength);
  }

  try {
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      // An explicit agent: false bypasses Node 24's opt-in environment proxy support and never forwards credentials.
      const req = httpRequest(
        url,
        {
          agent: false,
          method: options.method ?? "GET",
          headers,
          signal: requestSignal,
        },
        resolve,
      );
      req.on("error", reject);
      if (payload) req.end(payload);
      else req.end();
    });

    const status = response.statusCode ?? 0;
    const expected = options.expectedStatuses ?? [200];
    if (status >= 300 && status < 400) {
      response.destroy();
      throw new MetrixError(
        "response",
        "The local API could not complete the request. Check the API URL and try again.",
      );
    }
    const body = status === 204 ? "" : await text(response);
    if (!expected.includes(status)) {
      throw mapStatusError(status, body);
    }
    return { status, body };
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason;
    if (timeout.aborted) throw new MetrixError("timeout", "Metrix.Bar took too long to respond. Try again.");
    if (error instanceof MetrixError) throw error;
    throw new MetrixError("unavailable", "Open Metrix.Bar and check that its local API is enabled in Agent settings.");
  }
}

import http from "node:http";
import type { z } from "zod";
import { apiErrorSchema } from "../types/schemas";
import { redact } from "../utils/redact";
import { BusyError } from "./errors";

const MAX_RESPONSE_BYTES = 1024 * 1024;

export interface ClientConfig {
  /** Origin without a trailing slash, for example `http://busybar.local`. */
  baseUrl: string;
  password?: string;
  timeoutMs: number;
}

export interface RequestOptions<T> {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  query?: Record<string, string | number>;
  json?: unknown;
  binary?: Buffer;
  schema: z.ZodType<T>;
  timeoutMs?: number;
}

interface RawResponse {
  status: number;
  body: string;
}

/**
 * The only place that talks to the BUSY Bar.
 *
 * It uses `node:http` instead of `fetch`: BUSY Bar firmware pads the
 * `Content-Length` header with spaces, and `fetch` (undici) rejects those
 * responses with UND_ERR_RES_CONTENT_LENGTH_MISMATCH.
 */
export class BusyClient {
  constructor(private readonly config: ClientConfig) {}

  async request<T>(path: string, options: RequestOptions<T>): Promise<T> {
    const { status, body } = await this.send(path, options);
    if (status < 200 || status >= 300) throw this.httpError(status, body);

    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      if (isWebPage(body)) throw unsupported(status);
      throw new BusyError("invalid-response", "The device sent a response that is not valid JSON.");
    }
    const result = options.schema.safeParse(parsed);
    if (!result.success) {
      const field = result.error.issues[0]?.path.join(".") || "response";
      throw new BusyError("invalid-response", `The device sent an unexpected value for "${field}".`);
    }
    return result.data;
  }

  /** For endpoints that return raw data instead of JSON. */
  async requestText(path: string, query: Record<string, string | number>): Promise<string> {
    const { status, body } = await this.send(path, { query });
    if (status < 200 || status >= 300) throw this.httpError(status, body);
    return body;
  }

  private send(path: string, options: Partial<RequestOptions<unknown>>): Promise<RawResponse> {
    const url = new URL(`${this.config.baseUrl}/api/${path}`);
    for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, String(value));

    const method = options.method ?? "GET";
    const payload =
      options.binary ?? (options.json === undefined ? undefined : Buffer.from(JSON.stringify(options.json)));
    const headers: Record<string, string | number> = { Accept: "application/json" };
    if (this.config.password) headers["X-API-Token"] = this.config.password;
    if (method !== "GET") headers["Content-Length"] = payload?.length ?? 0;
    if (payload) headers["Content-Type"] = options.binary ? "application/octet-stream" : "application/json";

    const timeoutMs = options.timeoutMs ?? this.config.timeoutMs;

    return new Promise((resolve, reject) => {
      // The device has IPv4 only. Without `family`, macOS waits 5 seconds for an IPv6 address of a `.local` name.
      const request = http.request(url, { method, headers, agent: false, family: 4 }, (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            request.destroy(new BusyError("invalid-response", "The device sent too much data."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () => {
          clearTimeout(deadline);
          resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") });
        });
        response.on("error", fail);
      });
      const fail = (error: Error) => {
        clearTimeout(deadline);
        reject(this.networkError(error));
      };
      // A total deadline: socket timeouts do not cover DNS or a slow trickle of data.
      const deadline = setTimeout(() => {
        request.destroy(
          new BusyError("timeout", `No answer after ${timeoutMs / 1000} seconds. Check that it is awake.`),
        );
      }, timeoutMs);
      request.on("error", fail);
      request.end(payload);
    });
  }

  private networkError(error: Error): BusyError {
    if (error instanceof BusyError) return error;
    const code = (error as NodeJS.ErrnoException).code;
    switch (code) {
      case "ENOTFOUND":
      case "EAI_AGAIN":
        return new BusyError("offline", "The device address was not found on this network.");
      case "ECONNREFUSED":
        return new BusyError("offline", "The device refused the connection. Check that HTTP access is on.");
      case "EHOSTUNREACH":
      case "ENETUNREACH":
      case "EHOSTDOWN":
      case "ETIMEDOUT":
        return new BusyError("offline", "The device is not reachable. Check its power and network.");
      case "ECONNRESET":
      case "EPIPE":
        return new BusyError("offline", "The device closed the connection. Try again.");
      default:
        // Never pass the raw message on: Node includes the device address in it.
        return new BusyError("offline", `The connection failed${code ? ` (${code})` : ""}.`);
    }
  }

  private httpError(status: number, body: string): BusyError {
    if (status === 401 || status === 403) {
      return new BusyError(
        "auth",
        this.config.password
          ? "The BUSY Bar did not accept the password. Replace it in the extension preferences."
          : "This connection needs the BUSY Bar password. Add it in the extension preferences.",
        status,
      );
    }
    let detail = "";
    try {
      const parsed = apiErrorSchema.safeParse(JSON.parse(body));
      if (parsed.success) detail = redact(parsed.data.error, [this.config.password]).slice(0, 200);
    } catch {
      // The body is not JSON; the status code is enough.
    }
    const message = detail || `HTTP ${status}`;
    if (status === 405 || status === 501 || (status === 404 && isWebPage(body))) return unsupported(status);
    if (status === 404) return new BusyError("not-found", message, status);
    if (status === 409) return new BusyError("conflict", message, status);
    if (status === 413) return new BusyError("invalid-input", "The file is too large for the BUSY Bar.", status);
    return new BusyError("http", message, status);
  }
}

/**
 * Firmware without a route answers with a page of its web interface. A known
 * route answers with JSON, also for 404.
 */
function isWebPage(body: string): boolean {
  return /^\s*</.test(body);
}

function unsupported(status: number): BusyError {
  return new BusyError("unsupported", "Update the BUSY Bar firmware to use this feature.", status);
}

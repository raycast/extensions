import { request as httpsRequest } from "node:https";

import { fetch as undiciFetch } from "undici";

import { detectProxyUrl, getProxyAgent } from "./proxy";
import { UI } from "./strings";

const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 300;
const PRE_REQUEST_ERROR_CODES = new Set([
  "EAI_AGAIN",
  "ECONNREFUSED",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENOTFOUND",
  "UND_ERR_CONNECT_TIMEOUT",
]);

export interface HttpResponse {
  status: number;
  contentType: string;
  body: string;
}

export interface HttpRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  headers?: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

type Transport = "direct" | "proxy";

interface RetryableError {
  status?: number;
  code?: string;
  retryViaProxy?: boolean;
}

let preferredTransport: Transport | undefined;

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function createAbortError(): Error {
  const error = new Error(UI.http.requestCancelled);
  error.name = "AbortError";
  return error;
}

function createTimeoutError(): Error {
  const error = new Error(UI.http.requestTimedOut);
  error.name = "TimeoutError";
  return error;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildHeaders(
  options: HttpRequestOptions,
  includeContentLength = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "Rlibra/1.0",
  };

  for (const [key, value] of Object.entries(options.headers ?? {})) {
    if (value) headers[key] = value;
  }

  if (includeContentLength && options.body) {
    headers["Content-Length"] = String(Buffer.byteLength(options.body));
  }

  return headers;
}

function requestDirect(
  url: string,
  options: HttpRequestOptions,
): Promise<HttpResponse> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let settled = false;

    const cleanup = () => {
      options.signal?.removeEventListener("abort", onAbort);
    };
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback();
    };
    const fail = (error: unknown) => finish(() => reject(error));

    const req = httpsRequest(
      url,
      {
        method: options.method ?? "GET",
        headers: buildHeaders(options, true),
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer | string) => {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
        });
        response.on("aborted", () =>
          fail(new Error(UI.http.responseInterrupted)),
        );
        response.on("error", fail);
        response.on("end", () => {
          finish(() =>
            resolve({
              status: response.statusCode ?? 0,
              contentType: String(response.headers["content-type"] ?? ""),
              body: Buffer.concat(chunks).toString("utf8"),
            }),
          );
        });
      },
    );

    function onAbort() {
      req.destroy(createAbortError());
    }

    req.on("error", fail);
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) onAbort();

    req.setTimeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS, () => {
      req.destroy(createTimeoutError());
    });

    req.end(options.body);
  });
}

async function requestProxy(
  url: string,
  proxyUrl: string,
  options: HttpRequestOptions,
): Promise<HttpResponse> {
  const controller = new AbortController();
  let timedOut = false;

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? REQUEST_TIMEOUT_MS);

  const onAbort = () => controller.abort();
  const signal = options.signal;
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    const response = await undiciFetch(url, {
      method: options.method ?? "GET",
      headers: buildHeaders(options),
      body: options.body,
      dispatcher: getProxyAgent(proxyUrl),
      signal: controller.signal,
    });
    const body = await response.text();
    return {
      status: response.status,
      contentType: response.headers.get("content-type") ?? "",
      body,
    };
  } catch (error) {
    if (signal?.aborted) throw createAbortError();
    if (timedOut) throw createTimeoutError();
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

function isHardError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const candidate = error as Error & RetryableError;
  if (candidate.retryViaProxy) return false;
  if (candidate.code) {
    return typeof candidate.status === "number" && candidate.status < 500;
  }
  return (
    typeof candidate.status === "number" &&
    candidate.status >= 400 &&
    candidate.status < 500
  );
}

function isDefinitelyBeforeRequest(error: unknown, depth = 0): boolean {
  if (depth > 4 || !(error instanceof Error) || error.name === "TimeoutError") {
    return false;
  }

  const candidate = error as Error & RetryableError & { cause?: unknown };
  if (candidate.code && PRE_REQUEST_ERROR_CODES.has(candidate.code)) {
    return true;
  }

  return candidate.cause
    ? isDefinitelyBeforeRequest(candidate.cause, depth + 1)
    : false;
}

export async function requestHttp<T>(
  url: string,
  options: HttpRequestOptions,
  parse: (response: HttpResponse) => T,
): Promise<T> {
  const proxyUrl = detectProxyUrl();
  const primary: Transport =
    preferredTransport === "proxy" && proxyUrl ? "proxy" : "direct";
  const transports: Transport[] =
    primary === "proxy"
      ? ["proxy", "direct"]
      : proxyUrl
        ? ["direct", "proxy"]
        : ["direct"];
  const maxAttempts = options.method === "POST" ? 1 : 2;
  const method = options.method ?? "GET";
  let lastError: unknown;
  let attemptedProxy = false;

  transportLoop: for (
    let transportIndex = 0;
    transportIndex < transports.length;
    transportIndex++
  ) {
    const transport = transports[transportIndex];
    const attempts = transport === "direct" ? maxAttempts : 1;

    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        if (transport === "proxy") attemptedProxy = true;
        const response =
          transport === "proxy" && proxyUrl
            ? await requestProxy(url, proxyUrl, options)
            : await requestDirect(url, options);
        const result = parse(response);
        preferredTransport = transport;
        return result;
      } catch (error) {
        if (options.signal?.aborted || isAbortError(error)) throw error;
        lastError = error;

        if (isHardError(error)) throw error;
        if (
          transportIndex < transports.length - 1 &&
          method !== "GET" &&
          !isDefinitelyBeforeRequest(error)
        ) {
          break transportLoop;
        }
        if ((error as RetryableError | undefined)?.retryViaProxy) break;
        if (
          proxyUrl &&
          transport === "direct" &&
          error instanceof Error &&
          error.name === "TimeoutError"
        ) {
          break;
        }
        if (attempt < attempts - 1) await delay(RETRY_DELAY_MS);
      }
    }
  }

  if (lastError instanceof Error) {
    const candidate = lastError as Error & RetryableError;
    if (candidate.name === "TimeoutError") {
      throw new Error(
        proxyUrl && attemptedProxy ? UI.http.bothTimedOut : UI.http.timeout,
      );
    }
    if (
      candidate.status !== undefined ||
      candidate.code ||
      candidate.retryViaProxy
    ) {
      throw lastError;
    }
  }

  throw new Error(proxyUrl ? UI.http.bothFailed : UI.http.networkFailed);
}

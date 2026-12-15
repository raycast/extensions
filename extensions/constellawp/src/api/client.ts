// HTTP client for the ConstellaWP public API (v1).
//
// No dependency, and no import from @raycast/api: the token, the host and the
// User-Agent arrive as parameters, so the CLI can share this folder as is.
// `fetch` and `AbortSignal` come from Node (Raycast runs Node 22).

import type { ErrorBody, Paginated } from "./types";

export const API_PREFIX = "/api/v1";
export const DEFAULT_TIMEOUT_MS = 30_000;

/** What a request needs to reach one account's API. */
export interface ApiConnection {
  /** Origin of the account's cell, without a trailing slash: https://ca.constellawp.com */
  host: string;
  /** Personal access token, `12|cwp_…` */
  token: string;
  /** Sent as User-Agent: the API Tokens page shows it under "Last used". */
  userAgent?: string;
  timeoutMs?: number;
}

export interface RequestOptions {
  body?: unknown;
  /**
   * Sent on POST: one UUID per user gesture, reused if the request is sent
   * again after a network failure. The API then answers what it answered first.
   */
  idempotencyKey?: string;
  signal?: AbortSignal;
  query?: Record<string, string | number | boolean | undefined>;
}

/** Codes set by this client for failures that never reached the API. */
export type ClientErrorCode = "network_error" | "timeout" | "unexpected_redirect" | "invalid_response" | "foreign_link";

export class ApiError extends Error {
  constructor(
    /** HTTP status, or 0 when no response came back. */
    public readonly status: number,
    /** Machine-readable reason: the API's `code`, or one of ClientErrorCode. */
    public readonly code: string | undefined,
    message: string,
    /** Details the API sends with some refusals. */
    public readonly details: ApiErrorDetails = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** The job holding the site, with a 409 `site_busy`. */
  get job(): ErrorBody["job"] {
    return this.details.job;
  }

  /** Seconds to wait, from Retry-After or `retry_after` on a 429. */
  get retryAfter(): number | undefined {
    return this.details.retryAfter;
  }
}

export interface ApiErrorDetails {
  job?: ErrorBody["job"];
  retryAfter?: number;
  /** Field errors of a 422 `validation_failed`. */
  errors?: Record<string, string[]>;
  /** With `site_unreachable`: `offline` or `disconnected`. */
  siteStatus?: string;
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** The origin of the account's API: https://ca.constellawp.com */
function accountOrigin(connection: ApiConnection): string {
  return new URL(connection.host).origin;
}

function foreignLink(host: string): ApiError {
  return new ApiError(0, "foreign_link", `The API pointed to another host (${host}). Request not sent.`);
}

/**
 * Build the URL of an API path, or check an absolute URL returned by the API
 * (a `links.next`). An absolute URL is followed only when it names the
 * account's own host, and it is rebuilt on the account's origin: the token is
 * never sent anywhere else.
 */
export function resolveUrl(connection: ApiConnection, pathOrUrl: string, query?: RequestOptions["query"]): URL {
  const origin = new URL(accountOrigin(connection));
  let url: URL;

  if (pathOrUrl.startsWith("/")) {
    const queryStart = pathOrUrl.indexOf("?");
    url = new URL(origin);
    url.pathname = `${API_PREFIX}${queryStart === -1 ? pathOrUrl : pathOrUrl.slice(0, queryStart)}`;
    url.search = queryStart === -1 ? "" : pathOrUrl.slice(queryStart);
  } else {
    const absolute = new URL(pathOrUrl);
    if (absolute.hostname !== origin.hostname) throw foreignLink(absolute.hostname);
    // Same host: keep the account's scheme and port, which a proxy may not
    // report. Set the path on a copy of the origin, never parse it again: a
    // path such as //other.example/page would be read as another host.
    url = new URL(origin);
    url.pathname = absolute.pathname;
    url.search = absolute.search;
  }

  if (url.origin !== origin.origin) throw foreignLink(url.host);

  // Fill in, never override: a `links.next` from Laravel drops the query it was
  // asked with (per_page, filters) unless the API appends it, so the caller
  // passes the same query on every page and only what is missing is added.
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && !url.searchParams.has(key)) url.searchParams.set(key, String(value));
  }

  return url;
}

function headersFor(connection: ApiConnection, method: string, options?: RequestOptions): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${connection.token}`,
    Accept: "application/json",
    "Accept-Language": "en",
  };
  if (connection.userAgent) headers["User-Agent"] = connection.userAgent;
  if (method !== "GET") {
    headers["Content-Type"] = "application/json";
    if (options?.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;
  }
  return headers;
}

async function errorFrom(response: Response): Promise<ApiError> {
  let body: ErrorBody | undefined;
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    body = undefined;
  }

  const retryAfterHeader = response.headers.get("Retry-After");
  const retryAfter =
    retryAfterHeader && /^\d+$/.test(retryAfterHeader)
      ? Number(retryAfterHeader)
      : typeof body?.retry_after === "number"
        ? body.retry_after
        : undefined;
  const message = typeof body?.message === "string" && body.message !== "" ? body.message : `HTTP ${response.status}`;

  return new ApiError(response.status, body?.code, message, {
    job: body?.job,
    retryAfter,
    errors: body?.errors,
    siteStatus: body?.site_status,
  });
}

/**
 * Send one request and return the decoded JSON body.
 * Throws ApiError for every failure, network and timeout included.
 */
export async function request<T>(
  connection: ApiConnection,
  method: "GET" | "POST",
  pathOrUrl: string,
  options?: RequestOptions,
): Promise<T> {
  const url = resolveUrl(connection, pathOrUrl, options?.query);
  const timeoutMs = connection.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = options?.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: headersFor(connection, method, options),
      body: options?.body === undefined ? undefined : JSON.stringify(options.body),
      // A redirect would carry the request elsewhere: refuse it instead.
      redirect: "manual",
      signal,
    });
  } catch (error) {
    if (options?.signal?.aborted) throw error;
    if (timeout.aborted) {
      throw new ApiError(0, "timeout", `${url.host} did not answer within ${Math.round(timeoutMs / 1000)} seconds.`);
    }
    throw new ApiError(0, "network_error", `Could not reach ${url.host}. Check your connection.`);
  }

  if (response.status >= 300 && response.status < 400) {
    throw new ApiError(
      response.status,
      "unexpected_redirect",
      `${url.host} answered with a redirect. Check the API URL of this account.`,
    );
  }

  if (!response.ok) throw await errorFrom(response);

  if (response.status === 204) return undefined as T;

  try {
    return (await response.json()) as T;
  } catch (error) {
    // Only a body that isn't JSON is an invalid answer. A body cut off by the
    // timeout or the network is a failure to reach the API, so "Try Again"
    // can send the request once more with the same Idempotency-Key.
    if (options?.signal?.aborted) throw error;
    if (timeout.aborted) {
      throw new ApiError(
        0,
        "timeout",
        `${url.host} did not finish answering within ${Math.round(timeoutMs / 1000)} seconds.`,
      );
    }
    if (error instanceof SyntaxError) {
      throw new ApiError(response.status, "invalid_response", `${url.host} did not answer with JSON.`);
    }
    throw new ApiError(0, "network_error", `The connection to ${url.host} broke before the answer arrived.`);
  }
}

/** One page of a paginated list, and the URL of the next one. */
export interface Page<T> {
  data: T[];
  next: string | null;
}

/** GET one page. `pathOrNext` is an API path, or a `next` returned by a previous page. */
export async function getPage<T>(
  connection: ApiConnection,
  pathOrNext: string,
  options?: Pick<RequestOptions, "signal" | "query">,
): Promise<Page<T>> {
  const body = await request<Paginated<T>>(connection, "GET", pathOrNext, options);
  return { data: body.data ?? [], next: body.links?.next ?? null };
}

/** GET every page by following `links.next`, up to `maxPages`. */
export async function getAll<T>(
  connection: ApiConnection,
  path: string,
  options?: Pick<RequestOptions, "signal" | "query"> & { maxPages?: number },
): Promise<T[]> {
  const items: T[] = [];
  const maxPages = options?.maxPages ?? 50;
  let next: string | null = path;

  for (let pages = 0; next && pages < maxPages; pages++) {
    const page: Page<T> = await getPage<T>(connection, next, options);
    items.push(...page.data);
    next = page.next;
  }

  return items;
}

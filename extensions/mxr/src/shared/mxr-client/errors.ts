import type { WorkspaceOwner } from "./workspace";

const MAX_TEXT_ERROR_CHARS = 300;

/** Base class for all errors thrown by `mxr-client`. */
export class MxrError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** Optional HTTP metadata attached to a {@link BridgeRequestError}. */
export interface BridgeRequestErrorMeta {
  headers?: Headers;
  retryAfterMs?: number;
  requestId?: string;
  workspace?: WorkspaceOwner;
  payload?: Record<string, unknown>;
  cause?: unknown;
}

/** Error thrown for non-2xx HTTP responses returned by the mxr bridge. */
export class BridgeRequestError extends MxrError {
  readonly status: number;
  readonly details: Record<string, unknown>;
  readonly payload?: Record<string, unknown>;
  readonly headers?: Headers;
  readonly retryAfterMs?: number;
  readonly requestId?: string;
  readonly workspace?: WorkspaceOwner;

  constructor(
    status: number,
    message: string,
    code?: string,
    details?: Record<string, unknown>,
    meta?: BridgeRequestErrorMeta,
  ) {
    super(message, code, meta?.cause !== undefined ? { cause: meta.cause } : undefined);
    this.status = status;
    this.details = details ?? {};
    this.payload = meta?.payload;
    this.headers = meta?.headers;
    this.retryAfterMs = meta?.retryAfterMs;
    this.requestId = meta?.requestId;
    this.workspace = meta?.workspace;
  }
}

/** HTTP 401 unauthorized error. Extends {@link BridgeRequestError}, so check this before `isBridgeRequestError`. */
export class BridgeUnauthorizedError extends BridgeRequestError {
  constructor(
    message = "Unauthorized",
    code = "unauthorized",
    details?: Record<string, unknown>,
    meta?: BridgeRequestErrorMeta,
  ) {
    super(401, message, code, details, meta);
  }
}

/** Transport-level error thrown when the bridge could not be reached. */
export class BridgeNetworkError extends MxrError {
  constructor(message = "Could not reach the mxr bridge.", options?: ErrorOptions) {
    super(message, "network_error", options);
  }
}

/** Error thrown when `timeoutMs`, `expiresAt`, or SSE `idleTimeoutMs` elapses before completion. */
export class BridgeTimeoutError extends MxrError {
  readonly timeoutMs: number;

  constructor(timeoutMs: number, message?: string, options?: ErrorOptions) {
    super(message ?? `Request timed out after ${timeoutMs}ms.`, "timeout", options);
    this.timeoutMs = timeoutMs;
  }
}

/** Error thrown when `enforceWorkspace` is enabled and the bridge reports a different workspace owner. */
export class WorkspaceConflictError extends MxrError {
  readonly expected?: WorkspaceOwner;
  readonly actual?: WorkspaceOwner;

  constructor(
    message = "Selected workspace changed.",
    expected?: WorkspaceOwner,
    actual?: WorkspaceOwner,
    options?: ErrorOptions,
  ) {
    super(message, "workspace_conflict", options);
    this.expected = expected;
    this.actual = actual;
  }
}

/** Returns true if `error` is any {@link MxrError}. */
export function isMxrError(error: unknown): error is MxrError {
  return error instanceof MxrError;
}

/** Returns true if `error` is a {@link BridgeRequestError} (including {@link BridgeUnauthorizedError}). */
export function isBridgeRequestError(error: unknown): error is BridgeRequestError {
  return error instanceof BridgeRequestError;
}

/** Returns true if `error` is a {@link BridgeUnauthorizedError} (HTTP 401). */
export function isBridgeUnauthorizedError(error: unknown): error is BridgeUnauthorizedError {
  return error instanceof BridgeUnauthorizedError;
}

/** Returns true if `error` is a {@link BridgeNetworkError}. */
export function isBridgeNetworkError(error: unknown): error is BridgeNetworkError {
  return error instanceof BridgeNetworkError;
}

/** Returns true if `error` is a {@link BridgeTimeoutError}. */
export function isBridgeTimeoutError(error: unknown): error is BridgeTimeoutError {
  return error instanceof BridgeTimeoutError;
}

/** Returns true if `error` is a {@link WorkspaceConflictError}. */
export function isWorkspaceConflictError(error: unknown): error is WorkspaceConflictError {
  return error instanceof WorkspaceConflictError;
}

/** Returns true if `error` represents a caller-initiated `AbortError`. */
export function isAbortError(error: unknown): error is Error {
  return (
    error instanceof Error &&
    (error.name === "AbortError" ||
      (typeof DOMException !== "undefined" && error instanceof DOMException && error.name === "AbortError"))
  );
}

/** Safely parses a JSON string into a plain object, returning `null` for non-objects or invalid JSON. */
export function parseJsonObject(body: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Parses an HTTP `Retry-After` header (delta seconds or HTTP-date) into milliseconds. */
export function parseRetryAfterMs(headerValue: string | null | undefined, nowMs = Date.now()): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1_000 : undefined;
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) return undefined;
  return Math.max(0, timestamp - nowMs);
}

function clipBodyText(body: string): string {
  const compact = body.replace(/\s+/g, " ").trim();
  if (!compact) return "";
  if (compact.length <= MAX_TEXT_ERROR_CHARS) return compact;
  return `${compact.slice(0, MAX_TEXT_ERROR_CHARS)}...`;
}

/** Parses a non-2xx bridge HTTP response body into a typed {@link BridgeRequestError} or {@link BridgeUnauthorizedError}. */
export function parseBridgeError(
  status: number,
  statusText: string,
  body: string,
  meta?: BridgeRequestErrorMeta,
): BridgeRequestError {
  const clipped = clipBodyText(body);
  const fallback = `${status} ${statusText}${clipped ? `: ${clipped}` : ""}`.trim();
  const payload = parseJsonObject(body);
  const retryAfterMs = meta?.retryAfterMs ?? parseRetryAfterMs(meta?.headers?.get("retry-after"));
  const requestId = meta?.requestId ?? meta?.headers?.get("x-mxr-request-id") ?? undefined;
  const enrichedMeta: BridgeRequestErrorMeta = {
    ...meta,
    retryAfterMs,
    requestId,
    payload: payload ?? undefined,
  };

  if (!payload) {
    return status === 401
      ? new BridgeUnauthorizedError(fallback, "unauthorized", undefined, enrichedMeta)
      : new BridgeRequestError(status, fallback, undefined, undefined, enrichedMeta);
  }

  const rawError = typeof payload.error === "string" ? payload.error.trim() : "";
  const rawMessage = typeof payload.message === "string" ? payload.message.trim() : "";
  const rawCode = typeof payload.code === "string" ? payload.code.trim() : "";

  let message: string;
  let code: string | undefined;
  if (rawMessage && rawError && !rawCode) {
    message = rawMessage;
    code = rawError;
  } else {
    message = rawError || rawMessage || fallback;
    code = rawCode || undefined;
  }

  const serverDetails =
    payload.details && typeof payload.details === "object" && !Array.isArray(payload.details)
      ? (payload.details as Record<string, unknown>)
      : undefined;
  const details = serverDetails ? { ...payload, ...serverDetails } : payload;

  if (status === 401) {
    return new BridgeUnauthorizedError(message, code ?? "unauthorized", details, enrichedMeta);
  }
  return new BridgeRequestError(status, message, code, details, enrichedMeta);
}

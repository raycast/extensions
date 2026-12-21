export type OpenCodeErrorCode =
  | "not_installed"
  | "unsupported_version"
  | "service_unavailable"
  | "bridge_unavailable"
  | "invalid_model"
  | "attachment_too_large"
  | "session_failed"
  | "auth_failed"
  | "unknown";

/**
 * Normalised error carrying an error code and actionable remediation hint.
 */
export class OpenCodeModelsError extends Error {
  readonly code: OpenCodeErrorCode;
  readonly hint?: string;
  override readonly cause?: unknown;

  constructor(code: OpenCodeErrorCode, message: string, options?: { hint?: string; cause?: unknown }) {
    super(message);
    this.name = "OpenCodeModelsError";
    this.code = code;
    this.hint = options?.hint;
    this.cause = options?.cause;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

function getHttpStatus(err: unknown): number | undefined {
  const rec = asRecord(err);
  if (!rec) return undefined;
  if (typeof rec.status === "number") return rec.status;
  const cause = asRecord(rec.cause);
  if (cause && typeof cause.status === "number") return cause.status;
  return undefined;
}

/**
 * Returns true if the error represents an OpenCode rpc.unavailable response.
 */
export function isRpcUnavailableError(err: unknown): boolean {
  const rec = asRecord(err);
  if (!rec) return false;
  if (
    rec.type === "rpc.unavailable" ||
    rec.type === "rpc.not_found" ||
    rec.reason === "rpc.unavailable" ||
    rec._tag === "ServiceUnavailableError"
  ) {
    return true;
  }
  if (rec._tag === "RpcError" && (rec.type === "rpc.unavailable" || rec.type === "rpc.not_found")) {
    return true;
  }
  if (getHttpStatus(rec) === 503) {
    return true;
  }
  const cause = asRecord(rec.cause);
  if (
    cause &&
    (cause.type === "rpc.unavailable" ||
      cause.type === "rpc.not_found" ||
      cause.reason === "rpc.unavailable" ||
      cause._tag === "ServiceUnavailableError")
  ) {
    return true;
  }
  return err instanceof Error && /rpc\.unavailable|rpc\.not_found/i.test(err.message);
}

/**
 * Returns true if the error indicates a transient HTTP/socket transport failure during service startup or reload.
 */
export function isTransientTransportError(err: unknown): boolean {
  const msg = extractErrorMessage(err);
  return /ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|Transport:\s*fetch failed|Unable to connect/i.test(msg);
}

/**
 * Returns true if the error indicates an OpenCode session no longer exists.
 */
export function isSessionNotFoundError(err: unknown): boolean {
  const rec = asRecord(err);
  if (rec) {
    if (rec._tag === "SessionNotFoundError" || rec.reason === "SessionNotFoundError") return true;
    const cause = asRecord(rec.cause);
    if (cause && (cause._tag === "SessionNotFoundError" || cause.status === 404)) return true;
    if (getHttpStatus(rec) === 404) return true;
  }
  if (err instanceof Error) {
    return /session(?:\s+not\s+found|notfound)/i.test(err.message);
  }
  return false;
}

/**
 * Extracts the most descriptive message from SDK, structured, or generic errors.
 */
export function extractErrorMessage(err: unknown): string {
  if (err === null || err === undefined) return "Unknown error";
  if (typeof err === "string") return err;

  if (err instanceof OpenCodeModelsError) {
    return err.message;
  }

  const rec = asRecord(err);
  if (rec) {
    // SessionStructuredError or HTTP response JSON body
    if (typeof rec.message === "string" && rec.message.trim().length > 0) {
      const status = getHttpStatus(rec);
      const base = rec.message.trim();
      const response = asRecord(rec.response);
      if (response && typeof response.body === "string" && response.body.trim().length > 0) {
        const snippet = response.body.trim().slice(0, 240);
        return status ? `${base} (HTTP ${status}): ${snippet}` : `${base}: ${snippet}`;
      }
      return status && !base.includes(String(status)) ? `${base} (HTTP ${status})` : base;
    }

    const cause = asRecord(rec.cause);
    if (cause) {
      const causeMsg = extractErrorMessage(cause);
      if (typeof rec.reason === "string" && causeMsg && causeMsg !== "Unknown error") {
        return `${rec.reason}: ${causeMsg}`;
      }
      if (causeMsg && causeMsg !== "Unknown error") return causeMsg;
    }

    if (typeof rec.reason === "string" && rec.reason.trim().length > 0) {
      const status = getHttpStatus(rec);
      return status ? `${rec.reason} (HTTP ${status})` : rec.reason;
    }

    if (typeof rec.type === "string" && rec.type.trim().length > 0) {
      return rec.type;
    }
  }

  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }

  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

/**
 * Formats an error into a concise user-facing string with optional guidance.
 */
export function formatOpenCodeError(err: unknown): string {
  if (err instanceof OpenCodeModelsError) {
    return err.hint ? `${err.message} ${err.hint}` : err.message;
  }

  const status = getHttpStatus(err);
  if (status === 401 || status === 403) {
    return "Authentication to the OpenCode server failed (HTTP 401/403). Check your Server Password preference.";
  }

  const message = extractErrorMessage(err);
  if (/ECONNREFUSED|fetch failed|Unable to connect|network error/i.test(message)) {
    return `Could not reach the OpenCode service (${message}). Ensure OpenCode is running or enable Auto-Start Service in preferences.`;
  }

  return message;
}

export type ErrorKind =
  | "unauthenticated"
  | "offline"
  | "forbidden"
  | "rate_limit"
  | "malformed"
  | "oauth"
  | "cancelled"
  | "notes_disabled"
  | "api";

export class PrometheeError extends Error {
  readonly kind: ErrorKind;
  readonly detail?: string;
  readonly status?: number;

  constructor(kind: ErrorKind, message: string, options?: { detail?: string; status?: number }) {
    super(message);
    this.name = "PrometheeError";
    this.kind = kind;
    this.detail = options?.detail;
    this.status = options?.status;
  }
}

export const OFFLINE_TITLE = "No internet connection";
export const MALFORMED_MESSAGE = "Promethee returned a response the extension could not read.";
export const FORBIDDEN_MESSAGE = "You do not have permission to do this in Promethee.";
export const RATE_LIMIT_MESSAGE = "Promethee is rate limiting requests. Wait a moment, then try again.";
export const NOTES_DISABLED_MESSAGE = "Notes are turned off in Promethee. Turn notes on in the app, then try again.";
export const CONNECT_MESSAGE = "Connect Promethee to continue.";

export interface PresentedError {
  kind: ErrorKind;
  title: string;
  description?: string;
}

export function needsSignIn(error: unknown): boolean {
  const kind = describeError(error).kind;
  return kind === "unauthenticated" || kind === "cancelled" || kind === "oauth";
}

export function describeError(error: unknown): PresentedError {
  if (error instanceof PrometheeError) {
    if (error.kind === "offline") {
      return { kind: "offline", title: OFFLINE_TITLE, description: "Check your connection, then try again." };
    }
    if (error.kind === "unauthenticated") {
      return { kind: "unauthenticated", title: "Connect Promethee", description: error.message || CONNECT_MESSAGE };
    }
    if (error.kind === "cancelled") {
      return { kind: "cancelled", title: "Connection canceled", description: CONNECT_MESSAGE };
    }
    return {
      kind: error.kind,
      title: error.message,
      description: error.detail && error.detail !== error.message ? truncate(error.detail, 400) : undefined,
    };
  }

  if (isOfflineError(error)) {
    return { kind: "offline", title: OFFLINE_TITLE, description: "Check your connection, then try again." };
  }

  const message = error instanceof Error ? error.message : "Something went wrong.";
  if (isRedirectRejection(undefined, message)) {
    return { kind: "oauth", title: "Promethee rejected Raycast's redirect URI.", description: truncate(message, 400) };
  }
  return { kind: "api", title: "Something went wrong", description: truncate(message, 400) };
}

export function isOfflineError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  if (
    code &&
    ["ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"].includes(code)
  ) {
    return true;
  }
  const message = error instanceof Error ? error.message : "";
  const cause = "cause" in error ? error.cause : undefined;
  return /fetch failed|network|internet|ENOTFOUND|ECONNRESET/i.test(message) || (cause ? isOfflineError(cause) : false);
}

export function isRedirectRejection(status: number | undefined, body: string): boolean {
  const haystack = body.toLowerCase();
  return (
    haystack.includes("redirect_uri") ||
    haystack.includes("redirect uri") ||
    haystack.includes("invalid redirect") ||
    (status === 400 && haystack.includes("redirect"))
  );
}

export function isInvalidGrant(body: string): boolean {
  return /invalid_grant|invalid_token|token expired|refresh token/i.test(body);
}

export function isNotesDisabled(body: string): boolean {
  return /notes are (a feature|turned off|disabled)|turn notes on|notes feature/i.test(body);
}

export function httpError(status: number, body: string, retryAfter?: string): PrometheeError {
  const detail = truncate(body, 500);
  if (status === 401) {
    return new PrometheeError("unauthenticated", CONNECT_MESSAGE, { status, detail });
  }
  if (status === 403 || /insufficient|forbidden|permission/i.test(body)) {
    return new PrometheeError("forbidden", FORBIDDEN_MESSAGE, { status, detail });
  }
  if (status === 429) {
    const wait = retryAfter ? ` Try again in ${retryAfter} seconds.` : "";
    return new PrometheeError("rate_limit", `${RATE_LIMIT_MESSAGE}${wait}`, { status, detail });
  }
  if (isNotesDisabled(body)) {
    return new PrometheeError("notes_disabled", NOTES_DISABLED_MESSAGE, { status, detail });
  }
  if (isRedirectRejection(status, body)) {
    return new PrometheeError("oauth", "Promethee rejected Raycast's redirect URI.", { status, detail });
  }
  return new PrometheeError("api", "Promethee could not complete that request.", { status, detail });
}

export function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

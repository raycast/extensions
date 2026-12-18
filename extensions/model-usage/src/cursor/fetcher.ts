import { httpFetch } from "../agents/http.ts";
import {
  getCursorUserIdFromCookieHeader,
  isCursorAccessTokenJwt,
  readCursorAppAccessToken,
  resolveCursorAppAuthSession,
  type CursorAppAuthSession,
} from "./auth.ts";
import { cursorSummaryHasMeter, parseCursorUsage } from "./parser.ts";
import type { CursorRequestUsageResponse, CursorUsageSummary, CursorUserInfo } from "./parser.ts";
import type { CursorError, CursorUsage } from "./types.ts";

const API_ORIGIN = "https://cursor.com";
/** cursor.com serves its dashboard API to browsers; a browser user agent keeps it answering JSON. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/** Shown under a sign-in error on the card, like the not-connected card's hint. */
const SIGN_IN_HINT = "After signing in, press ⌘R to check again.";

const MESSAGES = {
  expired: "Cursor sign-in expired. Open Cursor to renew it.",
  invalidSession: "Cursor session expired or invalid. Open Cursor, sign in again, or paste a Cookie header.",
  rejected: "Cursor rejected the sign-in. Open Cursor, sign in again, or paste a new Cookie header.",
  notConfigured:
    "Cursor is not configured. Sign in to Cursor, or paste a cursor.com Cookie header in extension settings.",
  unsupportedToken:
    "Cursor's access token uses a format not supported by this extension (Cursor 3.27+ may have changed it). Please paste a cursor.com Cookie header in extension settings.",
  noSummary: "Cursor returned no usage summary.",
  unreadable: "Failed to parse Cursor usage",
} as const;

type CursorResult = { usage: CursorUsage | null; error: CursorError | null };
type ApiReply = { data: unknown; error: CursorError | null };
type CursorApi = (apiPath: string, query?: Record<string, string>) => Promise<ApiReply>;

/**
 * The cookie to send and where it came from. `userId` (from the session JWT) is used for request counts
 * and as a stable cache identity; `expired` means Cursor's own token has lapsed, and only Cursor renews it.
 */
export type CursorCredential = Omit<CursorAppAuthSession, "source" | "userId"> & {
  source: string;
  userId: string | null;
};

export interface FetchCursorUsageOptions {
  /** Read `/api/auth/me`. The caller reads it hourly and passes the last result in `identity` otherwise. */
  readIdentity?: boolean;
  identity?: CursorUserInfo | null;
  onIdentity?: (user: CursorUserInfo) => void;
}

const failure = (error: CursorError): CursorResult => ({ usage: null, error });
const trimmedOrNull = (value: string | undefined): string | null => value?.trim() || null;
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/** A cursor.com client for one cookie. Sign-in failures carry the ⌘R hint; anything else passes through. */
function cursorApi(cookieHeader: string): CursorApi {
  const headers = { Accept: "application/json", "User-Agent": BROWSER_USER_AGENT, Cookie: cookieHeader };
  return async (apiPath, query) => {
    const url = new URL(apiPath, API_ORIGIN);
    if (query) url.search = new URLSearchParams(query).toString();
    const reply = await httpFetch({
      url: url.toString(),
      headers,
      unauthorizedMessage: MESSAGES.invalidSession,
      forbiddenMessage: MESSAGES.rejected,
    });
    if (reply.error === null) return { data: reply.data, error: null };
    const { type, message, retryAt } = reply.error;
    const error: CursorError = { type, message };
    if (retryAt) error.retryAt = retryAt;
    if (type === "unauthorized") error.hint = SIGN_IN_HINT;
    return { data: null, error };
  };
}

/** A pasted cookie wins; otherwise Cursor's own sign-in (`appToken`, or read from disk when undefined). */
export function resolveCursorCredential(pasted?: string, appToken?: string | null): CursorCredential | null {
  const cookie = trimmedOrNull(pasted);
  if (cookie !== null) {
    const userId = getCursorUserIdFromCookieHeader(cookie);
    return { cookieHeader: cookie, source: "manual cookie", userId, expired: false };
  }
  const session = resolveCursorAppAuthSession({ accessToken: appToken });
  return session && { ...session, source: "Cursor" };
}

/**
 * Who the credential belongs to, for the usage cache: the user id when one can be read, so Cursor
 * renewing its token doesn't drop the cached numbers. A cookie without one falls back to the cookie.
 * Hashed before it is stored.
 */
export function cursorAuthKey(credential: CursorCredential | null): string {
  if (credential === null) return "";
  return credential.userId === null ? credential.cookieHeader : `cursor-user:${credential.userId}`;
}

export function getCursorNotConfiguredMessage(storedToken: string | null): string {
  const opaque = Boolean(storedToken) && !isCursorAccessTokenJwt(storedToken ?? "");
  return opaque ? MESSAGES.unsupportedToken : MESSAGES.notConfigured;
}

/** Capture the exact credential used to identify and fetch this reading. */
export function readCursorSession(pasted?: string) {
  const appToken = trimmedOrNull(pasted) === null ? readCursorAppAccessToken() : null;
  return { credential: resolveCursorCredential(pasted, appToken), appToken };
}

export async function fetchCursorUsage(pasted?: string, options: FetchCursorUsageOptions = {}): Promise<CursorResult> {
  return fetchCursorSession(readCursorSession(pasted), options);
}

export async function fetchCursorSession(
  { credential, appToken }: ReturnType<typeof readCursorSession>,
  options: FetchCursorUsageOptions = {},
): Promise<CursorResult> {
  const { readIdentity = true, identity = null } = options;
  if (!credential) return failure({ type: "not_configured", message: getCursorNotConfiguredMessage(appToken) });
  // Never send a token only Cursor can renew.
  if (credential.expired) return failure({ type: "unauthorized", message: MESSAGES.expired, hint: SIGN_IN_HINT });

  const api = cursorApi(credential.cookieHeader);
  const [summaryReply, meReply] = await Promise.all([
    api("/api/usage-summary"),
    readIdentity ? api("/api/auth/me") : undefined,
  ]);
  if (summaryReply.error) return failure(summaryReply.error);
  if (!isObject(summaryReply.data)) return failure({ type: "parse_error", message: MESSAGES.noSummary });

  const summary = summaryReply.data as CursorUsageSummary;
  const me = isObject(meReply?.data) ? (meReply.data as CursorUserInfo) : null;
  const userId = typeof me?.sub === "string" ? me.sub : (credential.userId ?? identity?.sub);
  if (me)
    options.onIdentity?.({
      sub: typeof me.sub === "string" ? me.sub : null,
      email: typeof me.email === "string" ? me.email : null,
      name: typeof me.name === "string" ? me.name : null,
    });
  let counts: CursorRequestUsageResponse | null = null;
  if (!cursorSummaryHasMeter(summary)) {
    if (!userId && meReply?.error) return failure(meReply.error);
    if (userId) {
      const reply = await api("/api/usage", { user: userId });
      if (reply.error) return failure(reply.error);
      if (isObject(reply.data)) counts = reply.data as CursorRequestUsageResponse;
    }
  }

  try {
    return { usage: parseCursorUsage(summary, me ?? identity, counts, credential.source), error: null };
  } catch (error) {
    return failure({ type: "parse_error", message: error instanceof Error ? error.message : MESSAGES.unreadable });
  }
}

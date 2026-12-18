import { httpFetch, type HttpFetchOptions, type HttpFetchResult } from "../agents/http.ts";
import { decodeJwtPayload } from "../agents/jwt.ts";
import {
  firstHistoryDay,
  parseCodexApiResponse,
  parseCodexDisplayName,
  parseCodexResetCredits,
  parseCodexTokenHistory,
  parseCodexUserId,
  utcDay,
  type CodexResetCredits,
} from "./parser.ts";
import type { CodexError, CodexTokenHistory, CodexUsage } from "./types.ts";

export {
  mergeCodexResetCredits,
  parseCodexApiResponse,
  parseCodexDisplayName,
  parseCodexResetCredits,
  parseCodexTokenHistory,
  parseCodexUserId,
  utcDay,
} from "./parser.ts";

const BACKEND = "https://chatgpt.com/backend-api";
const ENDPOINTS = {
  usage: `${BACKEND}/wham/usage`,
  resetCredits: `${BACKEND}/wham/rate-limit-reset-credits`,
  userSettings: `${BACKEND}/wham/settings/user`,
  profile: `${BACKEND}/calpico/chatgpt/profile`,
  dailyUsage: `${BACKEND}/wham/analytics/daily-workspace-usage-counts`,
};

/** The backend expects a browser-like client. */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const SIGN_IN_HINT = "After signing in, press ⌘R to check again.";
const EXPIRED_MESSAGE = "Codex sign-in expired. Run `codex` to renew it.";
const REJECTED_MESSAGE = "Codex rejected the sign-in. Run `codex login` to sign in again.";

type Request = typeof httpFetch;
type UsageResult = { usage: CodexUsage | null; error: CodexError | null };

/** Read at most hourly per account and kept between reads. Holds no tokens. */
export type CodexHourlyReads = { resetCredits?: CodexResetCredits; displayName?: string };

export type FetchCodexUsageOptions = {
  /** Reads the account's saved access token again (read-only), in case the Codex CLI renewed it. */
  userId?: string | null;
  reloadAccount?: () => { token: string; userId: string | null; accountId: string | null } | null;
  onRenewed?: (token: string) => void;
  request?: Request;
  now?: () => number;
};

/** Headers for every backend call; the workspace header picks the account when one is known. */
function headersFor(accountId: string | null | undefined, extra: Record<string, string> = {}): Record<string, string> {
  const workspace = accountId?.trim();
  return {
    Accept: "application/json",
    "User-Agent": BROWSER_USER_AGENT,
    ...(workspace ? { "ChatGPT-Account-ID": workspace } : {}),
    ...extra,
  };
}

/** A GET with the sign-in error wording every Codex call shares. */
function backendRequest(
  url: string,
  token: string,
  accountId: string | null | undefined,
  more: Partial<HttpFetchOptions> = {},
): HttpFetchOptions {
  return { url, token, headers: headersFor(accountId), unauthorizedMessage: EXPIRED_MESSAGE, ...more };
}

const signInProblem = (message: string): CodexError => ({ type: "unauthorized", message, hint: SIGN_IN_HINT });

/** True once the token's `exp` claim has passed. A token without a readable `exp` is tried as is. */
export function isCodexTokenExpired(token: string, now: number = Date.now()): boolean {
  const exp = decodeJwtPayload<{ exp?: unknown }>(token)?.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return false;
  return now >= exp * 1000;
}

/** The re-read token, if it differs from the one that failed and is still live; otherwise null. */
export function pickRenewedCodexToken(current: string, reread: string | null | undefined, now: number): string | null {
  if (!reread || reread === current) return null;
  return isCodexTokenExpired(reread, now) ? null : reread;
}

/** The sign-in email from the access token's profile claim. */
export function parseCodexTokenEmail(token: string): string | null {
  const claims = decodeJwtPayload<Record<string, unknown>>(token);
  const profile = claims?.["https://api.openai.com/profile"];
  const email = profile !== null && typeof profile === "object" ? (profile as { email?: unknown }).email : null;
  return typeof email === "string" && email.trim() !== "" ? email.trim() : null;
}

/**
 * One request per refresh: `wham/usage`, whose body also carries the limit-reset count. The reset
 * list and display name are hourly extras (`fetchCodexHourlyReads`).
 *
 * Codex renews its own tokens, so an expired token or a 401 only re-reads the account's auth.json,
 * once, and retries when that yields a different live token. 403s become a rejected sign-in, unless
 * they carry rate-limit headers.
 */
export async function fetchCodexUsage(
  token: string,
  accountId?: string | null,
  options: FetchCodexUsageOptions = {},
): Promise<UsageResult> {
  const request = options.request ?? httpFetch;
  const clock = options.now ?? Date.now;
  let bearer = token;
  let rereadSpent = false;

  /** Swaps in a renewed token from disk; only the first call looks. */
  const adoptRenewedToken = (): boolean => {
    if (rereadSpent) return false;
    rereadSpent = true;
    const next = options.reloadAccount?.();
    if (!next || !options.userId || next.userId !== options.userId || next.accountId !== (accountId ?? null))
      return false;
    const renewed = pickRenewedCodexToken(bearer, next.token, clock());
    if (renewed) {
      bearer = renewed;
      options.onRenewed?.(bearer);
    }
    return renewed !== null;
  };
  const askForUsage = (): Promise<HttpFetchResult> =>
    request(backendRequest(ENDPOINTS.usage, bearer, accountId, { forbiddenMessage: REJECTED_MESSAGE }));
  const expired: UsageResult = { usage: null, error: signInProblem(EXPIRED_MESSAGE) };

  if (isCodexTokenExpired(bearer, clock()) && !adoptRenewedToken()) return expired;

  let reply = await askForUsage();
  if (reply.status === 401 && adoptRenewedToken()) reply = await askForUsage();
  if (reply.status === 401) return expired;
  if (reply.error) {
    const error = reply.error.type === "unauthorized" ? { ...reply.error, hint: SIGN_IN_HINT } : reply.error;
    return { usage: null, error };
  }

  const parsed = parseCodexApiResponse(reply.data);
  const email = parseCodexTokenEmail(bearer);
  if (parsed.usage && email) parsed.usage.email = email;
  return parsed;
}

async function fetchResetCredits(
  token: string,
  accountId: string | null | undefined,
  request: Request,
): Promise<CodexResetCredits | null> {
  const reply = await request(
    backendRequest(ENDPOINTS.resetCredits, token, accountId, {
      headers: headersFor(accountId, { "OpenAI-Beta": "codex-1", originator: "Codex Desktop" }),
      timeoutMs: 4000,
    }),
  );
  return reply.error ? null : parseCodexResetCredits(reply.data);
}

/** The name on the ChatGPT profile: settings give the user id, the profile gives the name. */
export async function fetchCodexDisplayName(
  token: string,
  accountId?: string | null,
  request: Request = httpFetch,
): Promise<string | null> {
  const quick = { timeoutMs: 2500 };
  const settings = await request(backendRequest(ENDPOINTS.userSettings, token, accountId, quick));
  const userId = settings.error ? null : parseCodexUserId(settings.data);
  if (!userId) return null;

  const profileUrl = `${ENDPOINTS.profile}/${encodeURIComponent(userId)}`;
  const profile = await request(backendRequest(profileUrl, token, accountId, quick));
  return profile.error ? null : parseCodexDisplayName(profile.data);
}

/** The limit-reset list and display name. They cost extra requests, so callers make them at most hourly. */
export async function fetchCodexHourlyReads(
  token: string,
  accountId?: string | null,
  request: Request = httpFetch,
): Promise<CodexHourlyReads> {
  const [credits, name] = await Promise.all([
    fetchResetCredits(token, accountId, request),
    fetchCodexDisplayName(token, accountId, request),
  ]);
  return { resetCredits: credits ?? undefined, displayName: name ?? undefined };
}

/** Tokens used over the last 30 UTC days; undefined when the report can't be read. */
export async function fetchCodexTokenHistory(
  token: string,
  accountId?: string | null,
  now: Date = new Date(),
): Promise<CodexTokenHistory | undefined> {
  const query = new URLSearchParams({
    start_date: firstHistoryDay(now),
    end_date: utcDay(now),
    group_by: "day",
    workspace_user: "true",
  });
  const reply = await httpFetch(backendRequest(`${ENDPOINTS.dailyUsage}?${query}`, token, accountId));
  return reply.error ? undefined : (parseCodexTokenHistory(reply.data, now) ?? undefined);
}

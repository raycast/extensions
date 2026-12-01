import crypto from "node:crypto";
import { getPreferenceValues } from "@raycast/api";
import { clearPublicCache, readPublicCache, removePublicCache, writePublicCache } from "./cache";
import { decodeRedditSession, decodeTokenV2, hasUsableAuthCookies, isCookieExpired, redactSecrets } from "./cookies";
import {
  countCommentsRecursive,
  parseComment,
  parseCommentTree,
  parseMessage,
  parseModernNotification,
  parsePost,
  parsePostList,
  parseShredditNewFeed,
  parseShredditSearchPosts,
  parseSubreddit,
  parseUser,
  rebaseCommentDepths,
} from "./parsers";
import {
  type ActiveSessionConfig,
  loadActiveSessionConfig,
  persistRefreshedLocalCookies,
  updateLocalSessionAccount,
} from "./session-store";
import type {
  CommentSort,
  CookieSource,
  DecodedTokenV2,
  ExtensionPreferences,
  FeedSort,
  InboxTab,
  MoreCommentsStub,
  PaginatedListing,
  RateLimitBucket,
  RedditActivityItem,
  RedditComment,
  RedditMessage,
  RedditPost,
  RedditPostThread,
  RedditSessionStatus,
  RedditSubreddit,
  RedditUser,
  SearchSort,
  StoredAccountMeta,
  StoredCookie,
  TimeRange,
  UserActivityTab,
} from "./types";
import {
  REDDIT_OAUTH,
  REDDIT_WWW,
  encodeSubredditPath,
  isRedditHost,
  isRedditShareUrl,
  normalizeSubreddit,
  normalizeThingFullname,
  normalizeUsername,
  parsePostRef,
} from "./urls";

const DEFAULT_BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36";

const OAUTH_UA = `${process.platform === "darwin" ? "macos" : "windows"}:reddit-raycast:1.0.0`;

const DEFAULT_TIMEOUT_MS = 20_000;
const TOKEN_REFRESH_MARGIN_SEC = 300;
const ME_CACHE_TTL_MS = 5 * 60_000;
const MAX_RATE_LIMIT_WAIT_SEC = 10;
const MAX_READ_RETRIES = 2;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export class RedditApiError extends Error {
  status?: number;
  code?: string;
  url?: string;
  rateLimit?: RateLimitBucket;

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: string;
      url?: string;
      rateLimit?: RateLimitBucket;
    },
  ) {
    super(redactSecrets(message));
    this.name = "RedditApiError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.url = opts?.url;
    this.rateLimit = opts?.rateLimit;
  }
}

export function createAbortError(signal?: AbortSignal): Error {
  const reason: unknown = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const err = new Error("Request aborted.");
  err.name = "AbortError";
  return err;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
}

function isStrictlyPublicSubreddit(sub: RedditSubreddit): boolean {
  return sub.subredditType === "public" && !sub.quarantine;
}

function isTransientCacheFallbackError(err: unknown): boolean {
  if (!(err instanceof RedditApiError)) {
    return true;
  }
  if (err.code === "NETWORK_ERROR" || err.code === "TIMEOUT" || err.code === "RETRY_EXHAUSTED") {
    return true;
  }
  if (err.status !== undefined && err.status >= 500) {
    return true;
  }
  return false;
}

/**
 * Races a shared in-flight promise against a caller-specific AbortSignal so
 * React StrictMode double-mount cleanup never poisons another caller's shared work.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(createAbortError(signal));
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function getEffectiveBrowserUa(): string {
  try {
    const prefs = getPreferenceValues<ExtensionPreferences>();
    const custom = prefs.userAgent?.trim();
    if (custom) return custom;
  } catch {
    // Fallback outside Raycast runtime (e.g. unit checks).
  }
  return DEFAULT_BROWSER_UA;
}

function buildUrl(
  base: string,
  reqPath: string,
  query?: Record<string, string | number | boolean | undefined>,
  forceRawJson = false,
): URL {
  const expectedBase = new URL(base);
  const normalizedPath =
    reqPath.startsWith("http://") || reqPath.startsWith("https://")
      ? reqPath
      : `${base.replace(/\/+$/, "")}/${reqPath.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(normalizedPath);
  } catch {
    throw new RedditApiError(`Invalid request URL path: "${reqPath}"`, { status: 400, code: "INVALID_URL" });
  }
  if (url.origin !== expectedBase.origin) {
    throw new RedditApiError(`Refusing request to mismatched origin "${url.origin}".`, {
      status: 400,
      code: "INVALID_URL",
    });
  }
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined) {
        url.searchParams.set(k, String(v));
      }
    }
  }
  if (forceRawJson && !url.searchParams.has("raw_json")) {
    url.searchParams.set("raw_json", "1");
  }
  return url;
}

function encodeForm(fields: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      params.append(k, String(v));
    }
  }
  return params.toString();
}

export function isFastlyBlockHtml(status: number, contentType: string, bodyText: string): boolean {
  if (status !== 403) return false;
  if (contentType.includes("json")) return false;
  if (
    /blocked by network security|whoa there, pardner|you've been blocked|request blocked|fastly error/i.test(bodyText)
  ) {
    return true;
  }
  if (
    /<shreddit-app\b|<shreddit-title\b|private community|this community is private|quarantined|has been banned|is a private community/i.test(
      bodyText,
    )
  ) {
    return false;
  }
  return (
    contentType.includes("text/html") &&
    !/<shreddit-/i.test(bodyText) &&
    /varnish|fastly|network security|access denied|waf|<title>Blocked<\/title>/i.test(bodyText)
  );
}

function parseSetCookieHeader(raw: string): {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  expires?: number;
  deleted: boolean;
} | null {
  const parts = raw.split(";").map((p) => p.trim());
  const first = parts[0];
  if (!first) return null;
  const eq = first.indexOf("=");
  if (eq <= 0) return null;

  const name = first.slice(0, eq).trim();
  const value = first.slice(eq + 1).trim();
  let domain: string | undefined;
  let cpath: string | undefined;
  let secure: boolean | undefined;
  let httpOnly: boolean | undefined;
  let expires: number | undefined;
  let deleted = !value || value.toLowerCase() === "deleted";

  for (const attr of parts.slice(1)) {
    const aeq = attr.indexOf("=");
    const key = (aeq >= 0 ? attr.slice(0, aeq) : attr).trim().toLowerCase();
    const val = aeq >= 0 ? attr.slice(aeq + 1).trim() : "";
    if (key === "domain" && val) domain = val.toLowerCase();
    else if (key === "path" && val) cpath = val;
    else if (key === "secure") secure = true;
    else if (key === "httponly") httpOnly = true;
    else if (key === "max-age") {
      const sec = Number(val);
      if (Number.isFinite(sec)) {
        if (sec <= 0) deleted = true;
        else expires = Math.floor(Date.now() / 1000 + sec);
      }
    } else if (key === "expires" && val) {
      const ts = Date.parse(val);
      if (Number.isFinite(ts)) {
        const sec = Math.floor(ts / 1000);
        if (sec <= Date.now() / 1000) deleted = true;
        else expires = sec;
      }
    }
  }

  return { name, value, domain, path: cpath, secure, httpOnly, expires, deleted };
}

function classifyRedditError(opts: {
  status: number;
  parsed: unknown;
  urlPath: string;
  hostLabel: string;
  rateLimit?: RateLimitBucket;
  locationHeader?: string | null;
}): RedditApiError {
  const { status, parsed, urlPath, hostLabel, rateLimit, locationHeader } = opts;

  if (status === 302 && locationHeader && /\/subreddits\/search\b/i.test(locationHeader)) {
    return new RedditApiError(`Subreddit not found (${urlPath}).`, {
      status: 404,
      code: "SUBREDDIT_NOT_FOUND",
      url: urlPath,
      rateLimit,
    });
  }

  const rec =
    parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  const rawReason = typeof rec?.reason === "string" ? rec.reason.trim() : "";
  const reasonLower = rawReason.toLowerCase();
  const rawMessage = typeof rec?.message === "string" ? rec.message.trim() : "";
  const rawExplanation = typeof rec?.explanation === "string" ? rec.explanation.trim() : "";

  let code = `HTTP_${status}`;
  if (status === 429) code = "RATE_LIMITED";
  else if (reasonLower === "private") code = "SUBREDDIT_PRIVATE";
  else if (reasonLower === "quarantined") code = "SUBREDDIT_QUARANTINED";
  else if (reasonLower === "banned") code = "SUBREDDIT_BANNED";
  else if (status === 404) code = rawReason ? rawReason.toUpperCase() : "NOT_FOUND";
  else if (rawReason) code = rawReason;

  let message: string;
  if (status === 429) {
    message = `Reddit rate limit exceeded. Try again in ${rateLimit?.resetSec ?? "a few"} seconds.`;
  } else if (rawMessage || rawReason || rawExplanation) {
    const primary = rawMessage || rawReason;
    const extra: string[] = [];
    if (rawReason && rawReason.toLowerCase() !== primary.toLowerCase()) extra.push(`(${rawReason})`);
    if (
      rawExplanation &&
      rawExplanation.toLowerCase() !== primary.toLowerCase() &&
      rawExplanation.toLowerCase() !== rawReason.toLowerCase()
    ) {
      extra.push(rawExplanation);
    }
    message = extra.length ? `${primary}: ${extra.join(" ")}` : primary;
  } else {
    message = `HTTP ${status} from ${hostLabel}${urlPath}`;
  }

  return new RedditApiError(message, { status, code, url: urlPath, rateLimit });
}

interface TimedFetchResult {
  res: Response;
  text: string;
  contentType: string;
}

/** Executes `fetch` and reads the full response text under a single AbortController deadline. */
async function fetchTextWithTimeout(
  url: URL | string,
  init: Omit<RequestInit, "signal">,
  timeoutMs: number,
  callerSignal?: AbortSignal,
): Promise<TimedFetchResult> {
  if (callerSignal?.aborted) {
    throw createAbortError(callerSignal);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`));
  }, timeoutMs);

  const onCallerAbort = () => {
    controller.abort(createAbortError(callerSignal));
  };
  callerSignal?.addEventListener("abort", onCallerAbort, { once: true });

  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const contentLen = Number(res.headers.get("content-length"));
    if (Number.isFinite(contentLen) && contentLen > MAX_RESPONSE_BYTES) {
      await res.body?.cancel().catch(() => {});
      throw new RedditApiError("Reddit response exceeded maximum allowed size.", {
        status: res.status,
        code: "RESPONSE_TOO_LARGE",
      });
    }
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      throw new RedditApiError("Reddit response exceeded maximum allowed size.", {
        status: res.status,
        code: "RESPONSE_TOO_LARGE",
      });
    }
    return { res, text, contentType };
  } catch (err) {
    if (callerSignal?.aborted) {
      throw createAbortError(callerSignal);
    }
    if (timedOut) {
      throw new RedditApiError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, {
        code: "TIMEOUT",
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

export class RedditClient {
  private jar = new Map<string, StoredCookie>();
  private jarGeneration = 0;
  private cookieSource: CookieSource = "none";
  private lastFingerprint = "";
  private configWarning: string | undefined;
  private cachedAccount: StoredAccountMeta | null = null;
  private cachedMe: { data: Record<string, unknown>; fetchedAt: number } | null = null;
  private cachedModhash: string | null = null;
  private rateLimits: { bucket1?: RateLimitBucket; bucket2?: RateLimitBucket } = {};

  private inFlightSync: Promise<ActiveSessionConfig> | null = null;
  private inFlightRefresh: Promise<{ refreshed: boolean; method: string }> | null = null;
  private inFlightMe: Promise<Record<string, unknown>> | null = null;

  /** Synchronizes in-memory cookie jar with Raycast LocalStorage / Preferences / Cookie File. */
  async syncSession(signal?: AbortSignal): Promise<ActiveSessionConfig> {
    if (!this.inFlightSync) {
      const p = loadActiveSessionConfig().then((cfg) => {
        if (cfg.fingerprint !== this.lastFingerprint) {
          this.jarGeneration += 1;
          this.jar.clear();
          for (const c of cfg.cookies) {
            this.jar.set(c.name, c);
          }
          this.cookieSource = cfg.source;
          this.lastFingerprint = cfg.fingerprint;
          this.configWarning = cfg.warning;
          this.cachedAccount = cfg.account ?? null;
          this.cachedMe = null;
          this.cachedModhash = null;
          this.inFlightRefresh = null;
          this.inFlightMe = null;
        } else {
          this.configWarning = cfg.warning;
        }
        return cfg;
      });
      const wrapped = p.finally(() => {
        if (this.inFlightSync === wrapped) {
          this.inFlightSync = null;
        }
      });
      wrapped.catch(() => {});
      this.inFlightSync = wrapped;
    }
    return raceWithAbort(this.inFlightSync, signal);
  }

  /** Clears in-memory session state and public cache (called after Clear Cache or session update). */
  resetInMemoryState(): void {
    this.jarGeneration += 1;
    this.jar.clear();
    this.cookieSource = "none";
    this.lastFingerprint = "";
    this.configWarning = undefined;
    this.cachedAccount = null;
    this.cachedMe = null;
    this.cachedModhash = null;
    this.rateLimits = {};
    this.inFlightSync = null;
    this.inFlightRefresh = null;
    this.inFlightMe = null;
  }

  clearAllCaches(): void {
    clearPublicCache();
    this.cachedMe = null;
    this.cachedModhash = null;
    this.rateLimits = {};
  }

  getTokenV2(): string | null {
    return this.jar.get("token_v2")?.value || null;
  }

  getRedditSession(): string | null {
    return this.jar.get("reddit_session")?.value || null;
  }

  hasAuthenticatedCredentials(): boolean {
    return hasUsableAuthCookies(Array.from(this.jar.values()));
  }

  getCachedUsername(): string | null {
    const meName = this.cachedMe?.data?.name;
    if (typeof meName === "string" && meName.trim()) return meName.trim();
    if (this.cachedAccount?.username) return this.cachedAccount.username;
    return null;
  }

  getUserId(): string | null {
    const tv2 = this.getTokenV2();
    if (tv2) {
      const dec = decodeTokenV2(tv2);
      if (dec?.isLoggedIn && dec.aid) {
        return dec.aid.startsWith("t2_") ? dec.aid.toLowerCase() : `t2_${dec.aid.toLowerCase()}`;
      }
    }
    const rs = this.getRedditSession();
    if (rs) {
      const dec = decodeRedditSession(rs);
      if (dec?.sub) {
        return dec.sub.startsWith("t2_") ? dec.sub.toLowerCase() : `t2_${dec.sub.toLowerCase()}`;
      }
    }
    return this.cachedAccount?.userId ?? null;
  }

  private buildCookieHeader(opts?: { only?: string[]; extra?: Record<string, string> }): string {
    const pairs: string[] = [];
    const seen = new Set<string>();
    const onlySet = opts?.only ? new Set(opts.only) : null;

    if (opts?.extra) {
      for (const [k, v] of Object.entries(opts.extra)) {
        if (!k || !v) continue;
        pairs.push(`${k}=${v}`);
        seen.add(k);
      }
    }

    for (const c of this.jar.values()) {
      if (seen.has(c.name)) continue;
      if (onlySet && !onlySet.has(c.name)) continue;
      if (isCookieExpired(c)) continue;
      pairs.push(`${c.name}=${c.value}`);
    }
    return pairs.join("; ");
  }

  private absorbSetCookies(headers: Headers, expectedGen: number): boolean {
    if (this.jarGeneration !== expectedGen) return false;
    const list = headers.getSetCookie?.() || [];
    if (!list.length) return false;

    let authChanged = false;
    for (const raw of list) {
      const parsed = parseSetCookieHeader(raw);
      if (!parsed) continue;
      const isAuthCookie = parsed.name === "token_v2" || parsed.name === "reddit_session";
      const prev = this.jar.get(parsed.name);

      if (parsed.deleted) {
        if (!isAuthCookie) this.jar.delete(parsed.name);
        continue;
      }

      if (parsed.name === "token_v2") {
        const prevDec = prev?.value ? decodeTokenV2(prev.value) : null;
        const nextDec = decodeTokenV2(parsed.value);
        if (prevDec?.isLoggedIn && !nextDec?.isLoggedIn) continue;
      }

      if (isAuthCookie && prev?.value !== parsed.value) {
        authChanged = true;
      }

      this.jar.set(parsed.name, {
        name: parsed.name,
        value: parsed.value,
        domain: parsed.domain || prev?.domain || ".reddit.com",
        path: parsed.path || prev?.path || "/",
        secure: parsed.secure ?? prev?.secure ?? true,
        ...(parsed.httpOnly !== undefined
          ? { httpOnly: parsed.httpOnly }
          : prev?.httpOnly !== undefined
            ? { httpOnly: prev.httpOnly }
            : {}),
        ...(parsed.expires !== undefined
          ? { expires: parsed.expires }
          : prev?.expires !== undefined
            ? { expires: prev.expires }
            : {}),
      });
    }

    if (authChanged && this.cookieSource === "local_storage") {
      void persistRefreshedLocalCookies(Array.from(this.jar.values()), this.cachedAccount ?? undefined).catch(() => {});
    }
    return authChanged;
  }

  private recordRateLimit(headers: Headers, bucketHint?: 1 | 2): RateLimitBucket | undefined {
    const remRaw = headers.get("x-ratelimit-remaining");
    const usedRaw = headers.get("x-ratelimit-used");
    const resetRaw = headers.get("x-ratelimit-reset");
    if (remRaw === null && usedRaw === null && resetRaw === null) return undefined;

    const remaining = remRaw !== null ? Number(remRaw) : NaN;
    const used = usedRaw !== null ? Number(usedRaw) : 0;
    const resetSec = resetRaw !== null ? Number(resetRaw) : 0;
    if (!Number.isFinite(remaining)) return undefined;

    const bucket: RateLimitBucket = {
      remaining,
      used: Number.isFinite(used) ? used : 0,
      resetSec: Number.isFinite(resetSec) ? resetSec : 0,
      updatedAt: new Date().toISOString(),
    };

    const totalEstimate = bucket.remaining + bucket.used;
    if (totalEstimate > 150) this.rateLimits.bucket2 = bucket;
    else if (totalEstimate > 0) this.rateLimits.bucket1 = bucket;
    else if (bucketHint === 2) this.rateLimits.bucket2 = bucket;
    else this.rateLimits.bucket1 = bucket;

    return bucket;
  }

  private verifyRefreshedToken(
    candidate: string | null,
    prevToken: string | null,
    prevDec: DecodedTokenV2 | null,
  ): DecodedTokenV2 | null {
    if (!candidate) return null;
    const dec = decodeTokenV2(candidate);
    if (!dec || !dec.isLoggedIn) return null;
    if (dec.exp > 0 && dec.expiresInSec <= 0) return null;
    if (prevToken && candidate === prevToken) {
      if (!prevDec || !prevDec.isLoggedIn || dec.exp <= prevDec.exp) return null;
    }
    return dec;
  }

  /**
   * Refreshes `token_v2` using `reddit_session` via `/svc/shreddit/token` (or `HEAD /` fallback).
   * Shared single-flight promise isolated from caller AbortSignals for React StrictMode safety.
   */
  async refreshToken(force = false, signal?: AbortSignal): Promise<{ refreshed: boolean; method: string }> {
    await this.syncSession(signal);

    if (!force) {
      const current = this.getTokenV2();
      if (current) {
        const dec = decodeTokenV2(current);
        if (dec && dec.isLoggedIn && (dec.exp === 0 || dec.expiresInSec >= TOKEN_REFRESH_MARGIN_SEC)) {
          return { refreshed: false, method: "cached" };
        }
      }
    }

    if (!this.inFlightRefresh) {
      const gen = this.jarGeneration;
      const p = this.doRefreshToken(gen);
      const wrapped = p.finally(() => {
        if (this.inFlightRefresh === wrapped) {
          this.inFlightRefresh = null;
        }
      });
      wrapped.catch(() => {});
      this.inFlightRefresh = wrapped;
    }

    return raceWithAbort(this.inFlightRefresh, signal);
  }

  private async doRefreshToken(gen: number): Promise<{ refreshed: boolean; method: string }> {
    const redditSession = this.getRedditSession();
    if (!redditSession) {
      throw new RedditApiError(
        "Missing reddit_session cookie to refresh token_v2. Update your session cookies in Account & Session or Extension Preferences.",
        { status: 401, code: "NO_SESSION" },
      );
    }

    const prevToken = this.getTokenV2();
    const prevDec = prevToken ? decodeTokenV2(prevToken) : null;
    const csrf = crypto.randomBytes(16).toString("hex");
    const browserUa = getEffectiveBrowserUa();
    let primaryErr: unknown = null;

    // 1. Primary: POST https://www.reddit.com/svc/shreddit/token (OMIT token_v2)
    try {
      const { res, text, contentType } = await fetchTextWithTimeout(
        `${REDDIT_WWW}/svc/shreddit/token`,
        {
          method: "POST",
          headers: {
            Cookie: `reddit_session=${redditSession}; csrf_token=${csrf}`,
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: REDDIT_WWW,
            Referer: `${REDDIT_WWW}/`,
            "User-Agent": browserUa,
          },
          body: JSON.stringify({ csrf_token: csrf }),
        },
        DEFAULT_TIMEOUT_MS,
      );

      this.recordRateLimit(res.headers, 2);

      if (res.status === 403 && !isFastlyBlockHtml(res.status, contentType, text)) {
        throw new RedditApiError(
          "Your reddit_session cookie was rejected or expired. Export fresh Reddit cookies from any desktop browser and save them in Account & Session.",
          { status: 403, code: "SESSION_EXPIRED", url: "/svc/shreddit/token" },
        );
      }

      if (this.jarGeneration !== gen) {
        throw new RedditApiError("Session cookies changed during token refresh. Retry your request.", {
          status: 409,
          code: "SESSION_CHANGED",
        });
      }

      this.absorbSetCookies(res.headers, gen);

      if (res.ok && text.trim()) {
        let data: { token?: unknown; expires?: unknown } | null = null;
        try {
          data = JSON.parse(text) as { token?: unknown; expires?: unknown };
        } catch {
          data = null;
        }
        if (typeof data?.token === "string" && data.token) {
          const candidateDec = decodeTokenV2(data.token);
          if (candidateDec?.isLoggedIn && this.jarGeneration === gen) {
            const rawExp = typeof data.expires === "number" && data.expires > 0 ? data.expires : undefined;
            const expiresSec =
              rawExp !== undefined
                ? rawExp > 1e11
                  ? Math.floor(rawExp / 1000)
                  : Math.floor(rawExp)
                : candidateDec.exp > 0
                  ? candidateDec.exp
                  : undefined;
            this.jar.set("token_v2", {
              name: "token_v2",
              value: data.token,
              domain: ".reddit.com",
              path: "/",
              secure: true,
              httpOnly: true,
              ...(expiresSec !== undefined ? { expires: expiresSec } : {}),
            });
            if (this.cookieSource === "local_storage") {
              void persistRefreshedLocalCookies(Array.from(this.jar.values()), this.cachedAccount ?? undefined).catch(
                () => {},
              );
            }
          }
        }

        const fresh = this.getTokenV2();
        if (this.verifyRefreshedToken(fresh, prevToken, prevDec)) {
          return { refreshed: true, method: "shreddit_token" };
        }
      }
    } catch (err) {
      if (err instanceof RedditApiError && (err.code === "SESSION_EXPIRED" || err.code === "SESSION_CHANGED")) {
        throw err;
      }
      primaryErr = err;
    }

    // 2. Fallback: HEAD https://www.reddit.com/ with Cookie: reddit_session=... (OMIT token_v2)
    try {
      const { res } = await fetchTextWithTimeout(
        `${REDDIT_WWW}/`,
        {
          method: "HEAD",
          headers: {
            Cookie: `reddit_session=${redditSession}`,
            "User-Agent": browserUa,
          },
          redirect: "manual",
        },
        DEFAULT_TIMEOUT_MS,
      );

      this.recordRateLimit(res.headers, 2);

      if (res.status === 403) {
        throw new RedditApiError(
          "Your reddit_session cookie was rejected or expired. Export fresh Reddit cookies from any desktop browser and save them in Account & Session.",
          { status: 403, code: "SESSION_EXPIRED", url: "/" },
        );
      }

      if (this.jarGeneration !== gen) {
        throw new RedditApiError("Session cookies changed during token refresh. Retry your request.", {
          status: 409,
          code: "SESSION_CHANGED",
        });
      }

      this.absorbSetCookies(res.headers, gen);
      const fresh = this.getTokenV2();
      if (this.verifyRefreshedToken(fresh, prevToken, prevDec)) {
        return { refreshed: true, method: "head_www" };
      }
    } catch (err) {
      if (err instanceof RedditApiError && (err.code === "SESSION_EXPIRED" || err.code === "SESSION_CHANGED")) {
        throw err;
      }
      if (!primaryErr) primaryErr = err;
    }

    const reason = primaryErr instanceof Error ? primaryErr.message : "no valid logged-in token_v2 returned";
    throw new RedditApiError(
      `Failed to refresh Reddit access token (${reason}). Export fresh cookies from any desktop browser and update Account & Session.`,
      { status: 401, code: "REFRESH_FAILED" },
    );
  }

  private async ensureValidToken(signal?: AbortSignal): Promise<string> {
    await this.syncSession(signal);
    const current = this.getTokenV2();
    const dec = current ? decodeTokenV2(current) : null;

    if (dec && dec.isLoggedIn && (dec.exp === 0 || dec.expiresInSec >= TOKEN_REFRESH_MARGIN_SEC)) {
      return current!;
    }

    if (this.getRedditSession()) {
      await this.refreshToken(true, signal);
      const refreshed = this.getTokenV2();
      if (refreshed) return refreshed;
    }

    if (current && dec && dec.isLoggedIn && (dec.exp === 0 || dec.expiresInSec > 0)) {
      return current;
    }

    throw new RedditApiError(
      "Sign-in required for this action. Save Reddit session cookies from any desktop browser in Account & Session or Extension Preferences.",
      { status: 401, code: "NO_AUTH" },
    );
  }

  /** Fetches a classic Reddit `modhash` via `/api/me.json` as an optional cookie-auth fallback. */
  async fetchModhash(signal?: AbortSignal): Promise<string | null> {
    await this.syncSession(signal);
    if (this.cachedModhash) return this.cachedModhash;
    const rs = this.getRedditSession();
    if (!rs) return null;

    try {
      const payload = await this.wwwJsonRequest<Record<string, unknown>>("/api/me.json", {
        requireAuth: true,
        signal,
      });
      const data = payload?.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : null;
      const mh = typeof data?.modhash === "string" && data.modhash.trim() ? data.modhash.trim() : null;
      if (mh) this.cachedModhash = mh;
      return mh;
    } catch {
      return null;
    }
  }

  /** Executes an authenticated request against `https://oauth.reddit.com` (`Bearer <token_v2>`). */
  async oauthRequest<T = unknown>(
    method: "GET" | "POST",
    apiPath: string,
    opts?: {
      query?: Record<string, string | number | boolean | undefined>;
      form?: Record<string, string | number | boolean | undefined>;
      bucket?: 1 | 2;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const url = buildUrl(REDDIT_OAUTH, apiPath, opts?.query, true);
    const idempotent = method === "GET";
    const maxAttempts = idempotent ? MAX_READ_RETRIES + 1 : 1;
    let didTokenRefresh = false;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const reqGen = this.jarGeneration;
      const token = await this.ensureValidToken(opts?.signal);
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        "User-Agent": OAUTH_UA,
        Accept: "application/json",
      };
      let body: string | undefined;
      if (opts?.form) {
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        body = encodeForm(opts.form);
      }

      let res: Response;
      let text: string;
      let contentType: string;
      try {
        const fetched = await fetchTextWithTimeout(
          url,
          { method, headers, body, redirect: "manual" },
          DEFAULT_TIMEOUT_MS,
          opts?.signal,
        );
        res = fetched.res;
        text = fetched.text;
        contentType = fetched.contentType;
      } catch (err) {
        if (isAbortError(err)) throw err;
        // NEVER auto-retry mutating POST writes on network errors or timeouts!
        if (idempotent && attempt < maxAttempts - 1) {
          await sleep(500 * 2 ** attempt, opts?.signal);
          continue;
        }
        throw err instanceof RedditApiError
          ? err
          : new RedditApiError(
              `Network error calling Reddit (${url.pathname}): ${err instanceof Error ? err.message : String(err)}`,
              { code: "NETWORK_ERROR", url: url.pathname },
            );
      }

      const rateLimit = this.recordRateLimit(res.headers, opts?.bucket ?? 1);
      this.absorbSetCookies(res.headers, reqGen);

      // Single 401 refresh retry (auth rejected prior to execution)
      if (res.status === 401 && !didTokenRefresh && this.getRedditSession()) {
        didTokenRefresh = true;
        await this.refreshToken(true, opts?.signal);
        attempt -= 1;
        continue;
      }

      // Bounded backoff retries ONLY for idempotent GET requests (never replay POST writes)
      if (idempotent && attempt < maxAttempts - 1) {
        if (res.status === 502 || res.status === 503 || res.status === 504) {
          await sleep(600 * 2 ** attempt, opts?.signal);
          continue;
        }
        if (res.status === 429) {
          const retryAfter = Number(res.headers.get("retry-after"));
          const waitSec =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? retryAfter
              : rateLimit && rateLimit.resetSec > 0
                ? rateLimit.resetSec
                : NaN;
          if (Number.isFinite(waitSec) && waitSec <= MAX_RATE_LIMIT_WAIT_SEC) {
            await sleep(Math.ceil((waitSec + 0.5) * 1000), opts?.signal);
            continue;
          }
        }
      }

      if (isFastlyBlockHtml(res.status, contentType, text)) {
        throw new RedditApiError(`Reddit network security blocked ${url.pathname} (HTTP 403).`, {
          status: 403,
          code: "FASTLY_BLOCKED",
          url: url.pathname,
          rateLimit,
        });
      }

      let parsed: unknown = null;
      if (text.trim()) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
      } else {
        parsed = {};
      }

      if (!res.ok) {
        throw classifyRedditError({
          status: res.status,
          parsed,
          urlPath: url.pathname,
          hostLabel: "oauth.reddit.com",
          rateLimit,
          locationHeader: res.headers.get("location"),
        });
      }

      if (parsed === null) {
        if (res.status === 202 || res.status === 204 || contentType.includes("text/plain")) {
          return { ok: true, status: res.status } as T;
        }
        throw new RedditApiError(`Expected JSON from Reddit (${url.pathname}), received ${contentType || "unknown"}.`, {
          status: res.status,
          code: "INVALID_JSON",
          url: url.pathname,
          rateLimit,
        });
      }

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        if (typeof obj.error === "number" && obj.error >= 400) {
          throw classifyRedditError({
            status: obj.error,
            parsed,
            urlPath: url.pathname,
            hostLabel: "oauth.reddit.com",
            rateLimit,
          });
        }
        const jsonObj = obj.json && typeof obj.json === "object" ? (obj.json as Record<string, unknown>) : null;
        const apiErrors = jsonObj?.errors;
        if (Array.isArray(apiErrors) && apiErrors.length > 0) {
          const first = apiErrors[0];
          const errCode = Array.isArray(first) ? String(first[0]) : "REDDIT_API_ERROR";
          const summary = apiErrors
            .map((e) => (Array.isArray(e) ? `${e[0]}: ${e[1]}${e[2] ? ` (${e[2]})` : ""}` : String(e)))
            .join("; ");
          throw new RedditApiError(`Reddit API error: ${summary}`, {
            status: res.status,
            code: errCode,
            url: url.pathname,
            rateLimit,
          });
        }
      }

      return parsed as T;
    }

    throw new RedditApiError(`Request failed after retries (${url.pathname}).`, {
      code: "RETRY_EXHAUSTED",
      url: url.pathname,
    });
  }

  /**
   * Executes a JSON GET request against `https://www.reddit.com` using `reddit_session` cookie
   * when available, or anonymously for public feeds/posts/search/profiles when not signed in.
   */
  async wwwJsonRequest<T = unknown>(
    webPath: string,
    opts?: {
      query?: Record<string, string | number | boolean | undefined>;
      requireAuth?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    await this.syncSession(opts?.signal);
    const redditSession = this.getRedditSession();
    if (opts?.requireAuth && !redditSession) {
      throw new RedditApiError(
        "Missing reddit_session cookie. Save your browser cookies in Account & Session or Extension Preferences.",
        { status: 401, code: "NO_SESSION" },
      );
    }

    const url = buildUrl(REDDIT_WWW, webPath, opts?.query, true);
    const browserUa = getEffectiveBrowserUa();
    const maxAttempts = MAX_READ_RETRIES + 1;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const reqGen = this.jarGeneration;
      const headers: Record<string, string> = {
        "User-Agent": browserUa,
        Accept: "application/json",
        ...(redditSession ? { Cookie: `reddit_session=${this.getRedditSession() || redditSession}` } : {}),
      };

      let res: Response;
      let text: string;
      let contentType: string;
      try {
        const fetched = await fetchTextWithTimeout(
          url,
          { method: "GET", headers, redirect: "follow" },
          DEFAULT_TIMEOUT_MS,
          opts?.signal,
        );
        res = fetched.res;
        text = fetched.text;
        contentType = fetched.contentType;
      } catch (err) {
        if (isAbortError(err)) throw err;
        if (attempt < maxAttempts - 1) {
          await sleep(500 * 2 ** attempt, opts?.signal);
          continue;
        }
        throw err instanceof RedditApiError
          ? err
          : new RedditApiError(
              `Network error calling Reddit (${url.pathname}): ${err instanceof Error ? err.message : String(err)}`,
              { code: "NETWORK_ERROR", url: url.pathname },
            );
      }

      const rateLimit = this.recordRateLimit(res.headers, 1);
      if (redditSession) {
        this.absorbSetCookies(res.headers, reqGen);
      }

      if (attempt < maxAttempts - 1 && (res.status === 502 || res.status === 503 || res.status === 504)) {
        await sleep(600 * 2 ** attempt, opts?.signal);
        continue;
      }

      if (isFastlyBlockHtml(res.status, contentType, text)) {
        const hint = redditSession
          ? "Reddit network security blocked this request (HTTP 403). Try refreshing cookies from your desktop browser or setting Custom User-Agent in Extension Preferences."
          : "Reddit blocked anonymous access on this network (HTTP 403). Export session cookies from any desktop browser (Chrome, Edge, Safari, Firefox, Brave, Arc, Zen, etc.) and save them in Account & Session.";
        throw new RedditApiError(hint, {
          status: 403,
          code: "FASTLY_BLOCKED",
          url: url.pathname,
          rateLimit,
        });
      }

      let parsed: unknown = null;
      try {
        parsed = text.trim() ? JSON.parse(text) : {};
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        throw classifyRedditError({
          status: res.status,
          parsed,
          urlPath: url.pathname,
          hostLabel: "www.reddit.com",
          rateLimit,
        });
      }

      if (parsed === null) {
        throw new RedditApiError(
          `Expected JSON from www.reddit.com${url.pathname}, received ${contentType || "unknown"}.`,
          {
            status: res.status,
            code: "INVALID_JSON",
            url: url.pathname,
            rateLimit,
          },
        );
      }

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        if (typeof obj.error === "number" && obj.error >= 400) {
          throw classifyRedditError({
            status: obj.error,
            parsed,
            urlPath: url.pathname,
            hostLabel: "www.reddit.com",
            rateLimit,
          });
        }
      }

      return parsed as T;
    }

    throw new RedditApiError(`Request failed after retries (${url.pathname}).`, {
      code: "RETRY_EXHAUSTED",
      url: url.pathname,
    });
  }

  /** Executes a Shreddit HTML partial GET request (`www.reddit.com/svc/shreddit/...`) for `new` feeds & search. */
  async shredditGetHtml(
    webPath: string,
    query?: Record<string, string | number | boolean | undefined>,
    signal?: AbortSignal,
  ): Promise<string> {
    await this.syncSession(signal);
    const url = buildUrl(REDDIT_WWW, webPath, query, false);
    const reqGen = this.jarGeneration;
    const browserUa = getEffectiveBrowserUa();
    const cookieHeader = this.buildCookieHeader({
      only: ["reddit_session", "token_v2", "loid", "session_tracker", "edgebucket"],
    });

    const { res, text, contentType } = await fetchTextWithTimeout(
      url,
      {
        method: "GET",
        headers: {
          "User-Agent": browserUa,
          Accept: "text/vnd.reddit.partial+html, text/html, */*",
          Referer: `${REDDIT_WWW}/`,
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
        },
        redirect: "follow",
      },
      DEFAULT_TIMEOUT_MS,
      signal,
    );

    const rateLimit = this.recordRateLimit(res.headers, 2);
    this.absorbSetCookies(res.headers, reqGen);

    if (isFastlyBlockHtml(res.status, contentType, text)) {
      throw new RedditApiError("Reddit network security blocked this Shreddit request (HTTP 403).", {
        status: 403,
        code: "FASTLY_BLOCKED",
        url: url.pathname,
        rateLimit,
      });
    }

    if (!res.ok) {
      throw classifyRedditError({
        status: res.status,
        parsed: null,
        urlPath: url.pathname,
        hostLabel: "www.reddit.com",
        rateLimit,
      });
    }

    return text;
  }

  /** Calls `POST https://www.reddit.com/svc/shreddit/graphql` with double-submit `csrf_token`. */
  async shredditGraphql<T = Record<string, unknown>>(
    operation: string,
    variables: Record<string, unknown> = {},
    signal?: AbortSignal,
  ): Promise<T> {
    await this.syncSession(signal);
    const isMutation = /^(?:Mark|Create|Delete|Update|Send|Edit|Set|Remove|Add|Hide|Leave|Join)/i.test(operation);
    const maxAttempts = isMutation ? 1 : 2;
    let didTokenRefresh = false;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const reqGen = this.jarGeneration;
      const tokenV2 = await this.ensureValidToken(signal);
      const redditSession = this.getRedditSession();
      if (!redditSession) {
        throw new RedditApiError("Missing reddit_session cookie for Reddit GraphQL.", {
          status: 401,
          code: "NO_SESSION",
          url: "/svc/shreddit/graphql",
        });
      }

      const csrf = crypto.randomBytes(16).toString("hex");
      const cookieHeader = this.buildCookieHeader({
        only: ["reddit_session", "token_v2", "loid", "session_tracker", "edgebucket"],
        extra: {
          reddit_session: redditSession,
          token_v2: tokenV2,
          csrf_token: csrf,
        },
      });

      const { res, text, contentType } = await fetchTextWithTimeout(
        `${REDDIT_WWW}/svc/shreddit/graphql`,
        {
          method: "POST",
          headers: {
            Cookie: cookieHeader,
            "Content-Type": "application/json",
            Accept: "application/json",
            Origin: REDDIT_WWW,
            Referer: `${REDDIT_WWW}/`,
            "User-Agent": getEffectiveBrowserUa(),
          },
          body: JSON.stringify({ operation, variables, csrf_token: csrf }),
        },
        DEFAULT_TIMEOUT_MS,
        signal,
      );

      const rateLimit = this.recordRateLimit(res.headers, 2);
      this.absorbSetCookies(res.headers, reqGen);

      if (res.status === 401 && !didTokenRefresh && this.getRedditSession()) {
        didTokenRefresh = true;
        await this.refreshToken(true, signal);
        attempt -= 1;
        continue;
      }

      if (isFastlyBlockHtml(res.status, contentType, text)) {
        throw new RedditApiError(`Reddit network security blocked GraphQL (${operation}).`, {
          status: 403,
          code: "FASTLY_BLOCKED",
          url: "/svc/shreddit/graphql",
          rateLimit,
        });
      }

      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = null;
      }

      if (!res.ok) {
        throw classifyRedditError({
          status: res.status,
          parsed,
          urlPath: "/svc/shreddit/graphql",
          hostLabel: `GraphQL (${operation})`,
          rateLimit,
        });
      }

      if (!parsed) {
        throw new RedditApiError(`Expected JSON from Reddit GraphQL (${operation}).`, {
          status: res.status,
          code: "INVALID_JSON",
          url: "/svc/shreddit/graphql",
          rateLimit,
        });
      }

      if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
        const errMsg = parsed.errors
          .map((e) => {
            if (
              e &&
              typeof e === "object" &&
              "message" in e &&
              typeof (e as Record<string, unknown>).message === "string"
            ) {
              return (e as Record<string, unknown>).message as string;
            }
            return JSON.stringify(e);
          })
          .join("; ");
        throw new RedditApiError(`Reddit GraphQL (${operation}) error: ${errMsg}`, {
          status: res.status,
          code: "GQL_ERROR",
          url: "/svc/shreddit/graphql",
          rateLimit,
        });
      }

      return ((parsed.data !== undefined ? parsed.data : parsed) ?? {}) as T;
    }

    throw new RedditApiError(`GraphQL request failed (${operation}).`, { code: "RETRY_EXHAUSTED" });
  }

  /** Resolves Reddit mobile `/s/` share URLs strictly across Reddit hosts (max 3 redirects). */
  async resolveShareUrl(input: string, signal?: AbortSignal): Promise<string> {
    const trimmed = input.trim();
    if (!isRedditShareUrl(trimmed)) return trimmed;
    await this.syncSession(signal);

    let currentUrl = /^https?:\/\//i.test(trimmed)
      ? new URL(trimmed)
      : trimmed.startsWith("/")
        ? new URL(trimmed, REDDIT_WWW)
        : new URL(`/${trimmed}`, REDDIT_WWW);

    const rs = this.getRedditSession();
    const browserUa = getEffectiveBrowserUa();

    for (let hop = 0; hop < 3; hop += 1) {
      if (currentUrl.protocol !== "https:" && currentUrl.protocol !== "http:") {
        throw new RedditApiError(`Refusing non-HTTP share redirect protocol: ${currentUrl.protocol}`, {
          status: 400,
          code: "INVALID_SHARE_URL",
        });
      }
      if (!isRedditHost(currentUrl.hostname)) {
        throw new RedditApiError(`Refusing non-Reddit share URL host: ${currentUrl.hostname}`, {
          status: 400,
          code: "INVALID_SHARE_URL",
        });
      }

      const { res } = await fetchTextWithTimeout(
        currentUrl,
        {
          method: "GET",
          headers: {
            "User-Agent": browserUa,
            Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
            ...(rs ? { Cookie: `reddit_session=${rs}` } : {}),
          },
          redirect: "manual",
        },
        10_000,
        signal,
      );

      const loc = res.headers.get("location");
      if (!loc || res.status < 300 || res.status >= 400) {
        throw new RedditApiError(`Could not resolve Reddit share URL (HTTP ${res.status}).`, {
          status: res.status,
          code: "SHARE_RESOLVE_FAILED",
        });
      }

      const nextUrl = new URL(loc, currentUrl);
      if (!isRedditHost(nextUrl.hostname)) {
        throw new RedditApiError(`Share URL redirected outside Reddit: ${nextUrl.hostname}`, {
          status: 400,
          code: "INVALID_SHARE_URL",
        });
      }
      if (!isRedditShareUrl(nextUrl.toString())) {
        return nextUrl.toString();
      }
      currentUrl = nextUrl;
    }

    throw new RedditApiError("Share URL did not resolve within 3 redirects.", {
      status: 400,
      code: "SHARE_RESOLVE_FAILED",
    });
  }

  /** Fetches the authenticated user's profile via `/api/v1/me` (StrictMode single-flight safe). */
  async getMe(forceRefresh = false, signal?: AbortSignal): Promise<Record<string, unknown>> {
    await this.syncSession(signal);
    if (!forceRefresh && this.cachedMe && Date.now() - this.cachedMe.fetchedAt < ME_CACHE_TTL_MS) {
      return this.cachedMe.data;
    }

    if (!this.inFlightMe || forceRefresh) {
      const p = this.oauthRequest<Record<string, unknown>>("GET", "/api/v1/me").then((me) => {
        this.cachedMe = { data: me, fetchedAt: Date.now() };
        if (typeof me?.name === "string" && me.name.trim()) {
          const uid =
            typeof me.id === "string" && me.id.trim()
              ? me.id.startsWith("t2_")
                ? me.id.toLowerCase()
                : `t2_${me.id.toLowerCase()}`
              : (this.getUserId() ?? undefined);
          this.cachedAccount = {
            username: me.name.trim(),
            ...(uid ? { userId: uid } : {}),
            verifiedAt: new Date().toISOString(),
          };
          if (this.cookieSource === "local_storage") {
            void updateLocalSessionAccount(this.cachedAccount).catch(() => {});
          }
        }
        return me;
      });
      const wrapped = p.finally(() => {
        if (this.inFlightMe === wrapped) {
          this.inFlightMe = null;
        }
      });
      wrapped.catch(() => {});
      this.inFlightMe = wrapped;
    }

    return raceWithAbort(this.inFlightMe, signal);
  }

  // ── High-Level Domain Methods ───────────────────────────────────────────────

  /** Fetches Home, Popular, All, or a Subreddit feed with pagination and anonymous fallback. */
  async getFeed(opts: {
    target: string;
    sort: FeedSort;
    timeRange?: TimeRange;
    limit?: number;
    after?: string;
    includeNsfw?: boolean;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditPost>> {
    await this.syncSession(opts.signal);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));
    const isAuth = this.hasAuthenticatedCredentials();
    const targetLower = opts.target.trim().toLowerCase();

    if (targetLower === "home" && !isAuth) {
      throw new RedditApiError(
        "Home feed requires signing in. Switch to Popular or All, or add your Reddit session cookies in Account & Session.",
        { status: 401, code: "NO_AUTH" },
      );
    }

    const effectiveSort: FeedSort = opts.sort === "best" && targetLower !== "home" ? "hot" : opts.sort;
    const timeWindow = effectiveSort === "top" ? (opts.timeRange ?? "day") : undefined;

    // Authenticated `new` feed uses Shreddit partials when reddit_session is present (Fastly blocks oauth /new)
    if (isAuth && effectiveSort === "new" && this.getRedditSession() && targetLower !== "all") {
      try {
        let webPath: string;
        const query: Record<string, string | number | boolean | undefined> = {
          ...(opts.after ? { after: opts.after } : {}),
        };
        if (targetLower === "home") {
          webPath = "/svc/shreddit/feeds/home-feed";
          query.sort = "NEW";
        } else if (targetLower === "popular") {
          webPath = "/svc/shreddit/feeds/popular-feed";
          query.sort = "NEW";
        } else {
          const sub = normalizeSubreddit(opts.target, { allowMulti: false });
          webPath = "/svc/shreddit/community-more-posts/new/";
          query.name = sub;
          query.feedLength = limit;
        }
        const html = await this.shredditGetHtml(webPath, query, opts.signal);
        const parsed = parseShredditNewFeed(html, { includeNsfw: opts.includeNsfw });
        if (parsed.posts.length > 0 || !opts.after) {
          const hydratedPosts = await this.hydrateSignedInPostState(parsed.posts, opts.signal);
          return {
            items: hydratedPosts,
            after: parsed.after,
            hasMore: Boolean(parsed.after && hydratedPosts.length > 0),
          };
        }
      } catch (err) {
        if (isAbortError(err)) throw err;
        // Fall through to OAuth/JSON if Shreddit partial fails.
      }
    }

    let apiPath: string;
    if (targetLower === "home") apiPath = `/${effectiveSort}`;
    else if (targetLower === "popular") apiPath = `/r/popular/${effectiveSort}`;
    else if (targetLower === "all") apiPath = `/r/all/${effectiveSort}`;
    else {
      const sub = normalizeSubreddit(opts.target, { allowMulti: true });
      apiPath = `/r/${encodeSubredditPath(sub)}/${effectiveSort}`;
    }

    const query: Record<string, string | number | boolean | undefined> = {
      limit,
      ...(opts.after ? { after: opts.after } : {}),
      ...(timeWindow ? { t: timeWindow } : {}),
    };

    const raw = isAuth
      ? await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>("GET", apiPath, {
          query,
          signal: opts.signal,
        })
      : await this.wwwJsonRequest<{ data?: { children?: unknown[]; after?: string | null } }>(`${apiPath}.json`, {
          query,
          signal: opts.signal,
        });

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items = parsePostList(children, { includeNsfw: opts.includeNsfw });
    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;

    return {
      items,
      after: nextAfter,
      hasMore: Boolean(nextAfter),
    };
  }

  /** Searches Reddit posts globally or scoped to a subreddit (with Shreddit + JSON fallback). */
  async searchPosts(opts: {
    query: string;
    subreddit?: string;
    sort?: SearchSort;
    timeRange?: TimeRange;
    limit?: number;
    after?: string;
    includeNsfw?: boolean;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditPost>> {
    await this.syncSession(opts.signal);
    const q = opts.query.trim();
    if (!q) return { items: [], hasMore: false };

    const sort = opts.sort ?? "relevance";
    const t = opts.timeRange ?? "all";
    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));
    const sub = opts.subreddit?.trim() ? normalizeSubreddit(opts.subreddit, { allowMulti: false }) : undefined;
    const isAuth = this.hasAuthenticatedCredentials();

    // Authenticated search uses Shreddit partials when reddit_session is present (Fastly blocks oauth /search)
    if (isAuth && this.getRedditSession()) {
      try {
        const webPath = sub ? `/svc/shreddit/r/${encodeSubredditPath(sub)}/search/` : "/svc/shreddit/search/";
        const html = await this.shredditGetHtml(
          webPath,
          {
            q,
            type: "posts",
            sort,
            t,
            ...(opts.after ? { cursor: opts.after } : {}),
          },
          opts.signal,
        );
        const parsed = parseShredditSearchPosts(html, { includeNsfw: opts.includeNsfw });
        return {
          items: parsed.posts,
          after: parsed.cursor,
          hasMore: Boolean(parsed.cursor && parsed.posts.length > 0),
        };
      } catch (err) {
        if (isAbortError(err)) throw err;
        // Fall through to JSON search endpoint if Shreddit fails.
      }
    }

    const searchPath = sub ? `/r/${encodeSubredditPath(sub)}/search` : "/search";
    const queryParams: Record<string, string | number | boolean | undefined> = {
      q,
      sort,
      t,
      limit,
      type: "link",
      ...(sub ? { restrict_sr: "1" } : {}),
      ...(opts.includeNsfw ? { include_over_18: "on" } : {}),
      ...(opts.after ? { after: opts.after } : {}),
    };

    const raw = isAuth
      ? await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>("GET", searchPath, {
          query: queryParams,
          signal: opts.signal,
        })
      : await this.wwwJsonRequest<{ data?: { children?: unknown[]; after?: string | null } }>(`${searchPath}.json`, {
          query: queryParams,
          signal: opts.signal,
        });

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items = parsePostList(children, { includeNsfw: opts.includeNsfw });
    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
    return {
      items,
      after: nextAfter,
      hasMore: Boolean(nextAfter),
    };
  }

  /** Searches subreddits by name/topic or runs typeahead autocomplete. */
  async searchSubreddits(opts: {
    query: string;
    limit?: number;
    after?: string;
    includeNsfw?: boolean;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditSubreddit>> {
    await this.syncSession(opts.signal);
    const q = opts.query.trim();
    if (!q) return { items: [], hasMore: false };
    const limit = Math.min(25, Math.max(1, opts.limit ?? 15));
    const isAuth = this.hasAuthenticatedCredentials();

    const queryParams = {
      q,
      limit,
      ...(opts.includeNsfw ? { include_over_18: "on" } : {}),
      ...(opts.after ? { after: opts.after } : {}),
    };

    const raw = isAuth
      ? await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
          "GET",
          "/subreddits/search",
          {
            query: queryParams,
            signal: opts.signal,
          },
        )
      : await this.wwwJsonRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
          "/subreddits/search.json",
          { query: queryParams, signal: opts.signal },
        );

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items = children
      .map((c) => parseSubreddit(c))
      .filter((s): s is RedditSubreddit => s !== null && (opts.includeNsfw || !s.nsfw));
    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;

    return { items, after: nextAfter, hasMore: Boolean(nextAfter) };
  }

  /** Fast typeahead subreddit autocomplete. */
  async autocompleteSubreddits(opts: {
    query: string;
    limit?: number;
    includeNsfw?: boolean;
    signal?: AbortSignal;
  }): Promise<RedditSubreddit[]> {
    await this.syncSession(opts.signal);
    const q = opts.query.trim();
    if (!q) return [];
    const limit = Math.min(10, Math.max(1, opts.limit ?? 5));
    const isAuth = this.hasAuthenticatedCredentials();

    const queryParams = {
      query: q,
      include_over_18: Boolean(opts.includeNsfw),
      include_profiles: false,
      limit,
    };

    const raw = isAuth
      ? await this.oauthRequest<{ data?: { children?: unknown[] } }>("GET", "/api/subreddit_autocomplete_v2", {
          query: queryParams,
          signal: opts.signal,
        })
      : await this.wwwJsonRequest<{ data?: { children?: unknown[] } }>("/api/subreddit_autocomplete_v2.json", {
          query: queryParams,
          signal: opts.signal,
        });

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    return children
      .map((c) => parseSubreddit(c))
      .filter((s): s is RedditSubreddit => s !== null && (opts.includeNsfw || !s.nsfw));
  }

  /** Lists popular subreddits for discovery (with safe public-cache read/write). */
  async getPopularSubreddits(opts?: {
    limit?: number;
    includeNsfw?: boolean;
    signal?: AbortSignal;
  }): Promise<RedditSubreddit[]> {
    const limit = Math.min(25, Math.max(1, opts?.limit ?? 15));
    const includeNsfw = Boolean(opts?.includeNsfw);
    const cacheKey = `popular-subreddits:${limit}:${includeNsfw ? "1" : "0"}`;

    await this.syncSession(opts?.signal);
    const isAuth = this.hasAuthenticatedCredentials();

    try {
      const raw = isAuth
        ? await this.oauthRequest<{ data?: { children?: unknown[] } }>("GET", "/subreddits/popular", {
            query: { limit },
            signal: opts?.signal,
          })
        : await this.wwwJsonRequest<{ data?: { children?: unknown[] } }>("/subreddits/popular.json", {
            query: { limit },
            signal: opts?.signal,
          });

      const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
      const items = children
        .map((c) => parseSubreddit(c))
        .filter((s): s is RedditSubreddit => s !== null && (includeNsfw || !s.nsfw));
      const publicItems = items
        .filter(isStrictlyPublicSubreddit)
        .map((s) => ({ ...s, subscribed: undefined, isModerator: undefined }));
      if (publicItems.length > 0) {
        writePublicCache(cacheKey, publicItems);
      }
      return items;
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (isTransientCacheFallbackError(err)) {
        const cached = readPublicCache<RedditSubreddit[]>(cacheKey, 60 * 60_000);
        if (cached) return cached;
      }
      throw err;
    }
  }

  /** Fetches community metadata for a subreddit (caches strictly public communities only). */
  async getSubredditInfo(subreddit: string, signal?: AbortSignal): Promise<RedditSubreddit> {
    await this.syncSession(signal);
    const sub = normalizeSubreddit(subreddit, { allowMulti: false });
    const cacheKey = `subreddit-info:${sub.toLowerCase()}`;
    const isAuth = this.hasAuthenticatedCredentials();

    try {
      const raw = isAuth
        ? await this.oauthRequest<unknown>("GET", `/r/${encodeSubredditPath(sub)}/about`, { signal })
        : await this.wwwJsonRequest<unknown>(`/r/${encodeSubredditPath(sub)}/about.json`, { signal });

      const parsed = parseSubreddit(raw);
      if (!parsed) {
        throw new RedditApiError(`Subreddit r/${sub} not found.`, { status: 404, code: "SUBREDDIT_NOT_FOUND" });
      }
      // Never write private, restricted, quarantined, or non-public community details to plaintext Cache.
      if (isStrictlyPublicSubreddit(parsed)) {
        writePublicCache(cacheKey, { ...parsed, subscribed: undefined, isModerator: undefined });
      } else {
        removePublicCache(cacheKey);
      }
      return parsed;
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (isTransientCacheFallbackError(err)) {
        const cached = readPublicCache<RedditSubreddit>(cacheKey, 30 * 60_000);
        if (cached && isStrictlyPublicSubreddit(cached)) {
          return cached;
        }
      }
      throw err;
    }
  }

  /** Fetches a full post and its nested comment tree (works authenticated or anonymous). */
  async getPostThread(opts: {
    postRef: string;
    sort?: CommentSort;
    limit?: number;
    depth?: number;
    signal?: AbortSignal;
  }): Promise<RedditPostThread> {
    await this.syncSession(opts.signal);
    const resolved = isRedditShareUrl(opts.postRef)
      ? await this.resolveShareUrl(opts.postRef, opts.signal)
      : opts.postRef;
    const ref = parsePostRef(resolved);
    const sort = opts.sort ?? "confidence";
    const limit = Math.min(200, Math.max(10, opts.limit ?? 100));
    const depth = Math.min(8, Math.max(2, opts.depth ?? 6));

    const query: Record<string, string | number | boolean | undefined> = {
      sort,
      limit,
      depth,
      ...(ref.commentId ? { comment: ref.commentId, context: 3 } : {}),
    };

    let payload: unknown[];
    if (this.getRedditSession() || !this.hasAuthenticatedCredentials()) {
      // Cookie JSON (authenticated) or public JSON (anonymous) on www.reddit.com
      payload = await this.wwwJsonRequest<unknown[]>(`/comments/${ref.id}.json`, {
        query,
        signal: opts.signal,
      });
    } else {
      // token_v2-only fallback via oauth.reddit.com
      try {
        payload = await this.oauthRequest<unknown[]>("GET", `/comments/${ref.id}`, {
          query,
          signal: opts.signal,
        });
      } catch (err) {
        if (isAbortError(err)) throw err;
        payload = await this.wwwJsonRequest<unknown[]>(`/comments/${ref.id}.json`, {
          query,
          signal: opts.signal,
        });
      }
    }

    const postListing = payload?.[0] as { data?: { children?: unknown[] } } | undefined;
    const rawPost = postListing?.data?.children?.[0];
    const post = parsePost(rawPost);
    if (!post) {
      throw new RedditApiError(`Post ${ref.fullname} was not found.`, { status: 404, code: "POST_NOT_FOUND" });
    }

    const commentListing = payload?.[1] as { data?: { children?: unknown[] } } | undefined;
    const rawComments = Array.isArray(commentListing?.data?.children) ? commentListing.data.children : [];
    const tree = parseCommentTree(rawComments, { maxDepth: depth - 1, maxComments: 150 });

    return {
      post,
      comments: tree.comments,
      moreStubs: tree.moreStubs,
      commentCount: tree.commentCount,
      sort,
    };
  }

  /** Best-effort hydrates authoritative `saved` and `voted` state onto signed-in Shreddit posts via OAuth `/by_id`. */
  private async hydrateSignedInPostState(posts: RedditPost[], signal?: AbortSignal): Promise<RedditPost[]> {
    if (posts.length === 0 || !this.hasAuthenticatedCredentials()) return posts;
    const names = posts
      .map((p) => p.fullname)
      .filter((fn) => /^t3_[a-z0-9]+$/i.test(fn))
      .slice(0, 50);
    if (names.length === 0) return posts;

    try {
      const raw = await this.oauthRequest<{ data?: { children?: unknown[] } }>("GET", `/by_id/${names.join(",")}`, {
        signal,
      });
      const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
      if (children.length === 0) return posts;

      const stateByFullname = new Map<string, { saved?: boolean; voted?: "up" | "down" }>();
      for (const child of children) {
        const parsed = parsePost(child);
        if (!parsed) continue;
        stateByFullname.set(parsed.fullname.toLowerCase(), {
          saved: Boolean(parsed.saved),
          voted: parsed.voted,
        });
      }

      return posts.map((post) => {
        const state = stateByFullname.get(post.fullname.toLowerCase());
        if (!state) return post;
        const next: RedditPost = { ...post };
        if (state.saved) next.saved = true;
        else delete next.saved;
        if (state.voted) next.voted = state.voted;
        else delete next.voted;
        return next;
      });
    } catch (err) {
      if (isAbortError(err)) throw err;
      return posts;
    }
  }

  /** Expands collapsed `more` comment branches for a post thread, preserving deeper stubs and retryable failures. */
  async expandMoreComments(opts: {
    postId: string;
    commentIds: string[];
    sort?: CommentSort;
    baseDepth?: number;
    signal?: AbortSignal;
  }): Promise<{
    comments: RedditComment[];
    moreStubs: MoreCommentsStub[];
    count: number;
    succeededIds: string[];
    failedIds: string[];
  }> {
    await this.syncSession(opts.signal);
    const sort = opts.sort ?? "confidence";
    const targetIds = opts.commentIds.slice(0, 4);
    const collected: RedditComment[] = [];
    const moreStubs: MoreCommentsStub[] = [];
    const seen = new Set<string>();
    const succeededIds: string[] = [];
    const failedIds: string[] = [];
    let firstError: unknown = null;

    const results = await Promise.allSettled(
      targetIds.map(async (origId) => {
        const cleanCid = origId.replace(/^t1_/i, "").toLowerCase();
        const payload = await this.wwwJsonRequest<unknown[]>(`/comments/${opts.postId}/_/${cleanCid}.json`, {
          query: { depth: 5, limit: 40, sort },
          signal: opts.signal,
        });
        const listing = payload?.[1] as { data?: { children?: unknown[] } } | undefined;
        return {
          origId,
          cleanCid,
          children: Array.isArray(listing?.data?.children) ? listing.data.children : [],
        };
      }),
    );

    if (opts.signal?.aborted) {
      throw createAbortError(opts.signal);
    }

    for (let i = 0; i < results.length; i += 1) {
      const res = results[i];
      const origId = targetIds[i];
      if (res.status !== "fulfilled") {
        failedIds.push(origId);
        if (!firstError) firstError = res.reason;
        continue;
      }

      succeededIds.push(origId);
      const { cleanCid, children } = res.value;
      const tree = parseCommentTree(children, { maxDepth: 4, maxComments: 40 });
      if (opts.baseDepth !== undefined && opts.baseDepth > 0) {
        rebaseCommentDepths(tree.comments, opts.baseDepth);
        for (const stub of tree.moreStubs) {
          stub.depth += opts.baseDepth;
        }
      }
      for (const c of tree.comments) {
        if (!seen.has(c.fullname)) {
          seen.add(c.fullname);
          collected.push(c);
        }
      }
      for (const stub of tree.moreStubs) {
        const filteredChildren = stub.childrenIds.filter((cid) => cid.replace(/^t1_/i, "").toLowerCase() !== cleanCid);
        if (stub.isContinueThread) {
          const parentClean = stub.parentId.replace(/^t1_/i, "").toLowerCase();
          if (parentClean && parentClean !== cleanCid) {
            moreStubs.push(stub);
          }
        } else if (filteredChildren.length > 0) {
          moreStubs.push({ ...stub, childrenIds: filteredChildren });
        }
      }
    }

    if (succeededIds.length === 0 && failedIds.length > 0) {
      throw firstError instanceof Error
        ? firstError
        : new RedditApiError("Failed to load more comments.", { code: "EXPAND_COMMENTS_FAILED" });
    }

    return {
      comments: collected,
      moreStubs,
      count: countCommentsRecursive(collected),
      succeededIds,
      failedIds,
    };
  }

  /** Fetches a Reddit user's profile (works authenticated or anonymous). */
  async getUserProfile(username: string, signal?: AbortSignal): Promise<RedditUser> {
    await this.syncSession(signal);
    const clean = normalizeUsername(username);
    const isAuth = this.hasAuthenticatedCredentials();

    const raw = isAuth
      ? await this.oauthRequest<unknown>("GET", `/user/${encodeURIComponent(clean)}/about`, { signal })
      : await this.wwwJsonRequest<unknown>(`/user/${encodeURIComponent(clean)}/about.json`, { signal });

    const user = parseUser(raw);
    if (!user) {
      throw new RedditApiError(`User u/${clean} not found.`, { status: 404, code: "USER_NOT_FOUND" });
    }
    return user;
  }

  /** Fetches a user's activity (`overview`, `submitted`, `comments`) or signed-in private tabs (`saved`, `upvoted`). */
  async getUserActivity(opts: {
    username?: string;
    tab: UserActivityTab;
    sort?: "new" | "hot" | "top";
    limit?: number;
    after?: string;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditActivityItem>> {
    await this.syncSession(opts.signal);
    const isAuth = this.hasAuthenticatedCredentials();
    const isPrivateTab = opts.tab === "saved" || opts.tab === "upvoted";

    let targetUser = opts.username?.trim() ? normalizeUsername(opts.username) : null;
    if (!targetUser || isPrivateTab) {
      if (!isAuth) {
        throw new RedditApiError(
          `Viewing ${opts.tab} requires signing in. Add your Reddit session cookies in Account & Session.`,
          { status: 401, code: "NO_AUTH" },
        );
      }
      let selfName = this.getCachedUsername();
      if (!selfName) {
        const me = await this.getMe(false, opts.signal);
        selfName = typeof me?.name === "string" ? me.name : null;
      }
      if (!selfName) {
        throw new RedditApiError("Could not determine signed-in username. Verify your session in Account & Session.", {
          status: 401,
          code: "NO_AUTH",
        });
      }
      targetUser = selfName;
    }

    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));
    const apiPath = `/user/${encodeURIComponent(targetUser)}/${opts.tab}`;
    const query = {
      sort: opts.sort ?? "new",
      limit,
      ...(opts.after ? { after: opts.after } : {}),
    };

    const raw = isAuth
      ? await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>("GET", apiPath, {
          query,
          signal: opts.signal,
        })
      : await this.wwwJsonRequest<{ data?: { children?: unknown[]; after?: string | null } }>(`${apiPath}.json`, {
          query,
          signal: opts.signal,
        });

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items: RedditActivityItem[] = [];
    for (const child of children) {
      const rec = child && typeof child === "object" ? (child as Record<string, unknown>) : null;
      if (rec?.kind === "t3") {
        const post = parsePost(child);
        if (post) items.push({ kind: "post", post });
      } else if (rec?.kind === "t1") {
        const comment = parseComment(child, 0);
        if (comment) items.push({ kind: "comment", comment });
      }
    }

    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
    return { items, after: nextAfter, hasMore: Boolean(nextAfter) };
  }

  /** Fetches the signed-in user's subscribed subreddits. */
  async getSubscriptions(opts?: {
    limit?: number;
    after?: string;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditSubreddit>> {
    await this.syncSession(opts?.signal);
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 50));
    const raw = await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
      "GET",
      "/subreddits/mine/subscriber",
      {
        query: {
          limit,
          ...(opts?.after ? { after: opts.after } : {}),
        },
        signal: opts?.signal,
      },
    );

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items = children.map((c) => parseSubreddit(c)).filter((s): s is RedditSubreddit => s !== null);
    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
    return { items, after: nextAfter, hasMore: Boolean(nextAfter) };
  }

  /** Fetches inbox messages/replies (with optional modern bell notifications merged on first page of inbox/unread). */
  async getInbox(opts: {
    where: InboxTab;
    limit?: number;
    after?: string;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditMessage>> {
    await this.syncSession(opts.signal);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));

    const legacyPromise = this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
      "GET",
      `/message/${opts.where}`,
      {
        query: {
          limit,
          ...(opts.after ? { after: opts.after } : {}),
        },
        bucket: 1,
        signal: opts.signal,
      },
    );

    const shouldMergeBell =
      !opts.after && (opts.where === "inbox" || opts.where === "unread") && Boolean(this.getRedditSession());
    const bellPromise = shouldMergeBell
      ? this.shredditGraphql<Record<string, unknown>>(
          "NotificationInboxFeedV2",
          { first: Math.min(20, limit) },
          opts.signal,
        ).catch(() => null)
      : Promise.resolve(null);

    const [legacySettled, bellSettled] = await Promise.allSettled([legacyPromise, bellPromise]);
    if (opts.signal?.aborted) {
      throw createAbortError(opts.signal);
    }

    const items: RedditMessage[] = [];
    const seen = new Set<string>();
    let nextAfter: string | undefined;

    if (legacySettled.status === "fulfilled") {
      const children = Array.isArray(legacySettled.value?.data?.children) ? legacySettled.value.data.children : [];
      for (const child of children) {
        const msg = parseMessage(child);
        if (msg && !seen.has(msg.fullname)) {
          seen.add(msg.fullname);
          items.push(msg);
        }
      }
      if (typeof legacySettled.value?.data?.after === "string" && legacySettled.value.data.after) {
        nextAfter = legacySettled.value.data.after;
      }
    } else if (!shouldMergeBell) {
      throw legacySettled.reason;
    }

    if (bellSettled.status === "fulfilled" && bellSettled.value) {
      const rawBell = bellSettled.value;
      const inboxNode = (rawBell.notificationInboxV2 ?? rawBell.notificationInbox) as
        { elements?: { edges?: unknown[] } } | undefined;
      const edges = Array.isArray(inboxNode?.elements?.edges) ? inboxNode.elements.edges : [];
      for (const edge of edges) {
        const notif = parseModernNotification(edge);
        if (!notif) continue;
        if (opts.where === "unread" && !notif.unread) continue;
        // Avoid duplicating items already present by context URL
        const dupContext = notif.context && items.some((existing) => existing.context === notif.context);
        if (!dupContext && !seen.has(notif.fullname)) {
          seen.add(notif.fullname);
          items.push(notif);
        }
      }
    }

    if (legacySettled.status === "rejected" && items.length === 0) {
      throw legacySettled.reason;
    }

    items.sort((a, b) => {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      return tb - ta;
    });

    return {
      items,
      after: nextAfter,
      hasMore: Boolean(nextAfter),
    };
  }

  // ── Authenticated Mutations (NEVER auto-retried on uncertain timeouts!) ─────

  async vote(target: string, dir: 1 | -1 | 0): Promise<void> {
    const fullname = normalizeThingFullname(target, "t3");
    await this.oauthRequest("POST", "/api/vote", {
      form: { id: fullname, dir },
      bucket: 2,
    });
  }

  async setSaved(target: string, save: boolean): Promise<void> {
    const fullname = normalizeThingFullname(target, "t3");
    await this.oauthRequest("POST", save ? "/api/save" : "/api/unsave", {
      form: { id: fullname },
      bucket: 1,
    });
  }

  async replyComment(target: string, text: string): Promise<{ fullname?: string; permalink?: string }> {
    const trimmed = text.trim();
    if (!trimmed) throw new RedditApiError("Reply text cannot be empty.", { status: 400, code: "EMPTY_REPLY" });
    const fullname = normalizeThingFullname(target, "t3");
    const res = await this.oauthRequest<{
      json?: { data?: { things?: Array<{ data?: { name?: string; permalink?: string } }> } };
    }>("POST", "/api/comment", {
      form: { api_type: "json", thing_id: fullname, text: trimmed },
      bucket: 2,
    });
    const d = res?.json?.data?.things?.[0]?.data;
    return {
      ...(d?.name ? { fullname: d.name } : {}),
      ...(d?.permalink ? { permalink: `${REDDIT_WWW}${d.permalink}` } : {}),
    };
  }

  async setSubscribed(subreddit: string, subscribe: boolean): Promise<void> {
    const srName = normalizeSubreddit(subreddit, { allowMulti: false });
    await this.oauthRequest("POST", "/api/subscribe", {
      form: { action: subscribe ? "sub" : "unsub", sr_name: srName },
      bucket: 1,
    });
  }

  async markMessageRead(msg: RedditMessage, read: boolean): Promise<void> {
    if (msg.source === "bell") {
      if (!read) {
        throw new RedditApiError("Reddit bell notifications can only be marked as read.", {
          status: 400,
          code: "UNSUPPORTED",
        });
      }
      const data = await this.shredditGraphql<Record<string, unknown>>("MarkNotificationRead", {
        input: { notificationId: msg.id },
      });
      const resultObj =
        data?.readNotificationLoggedIn && typeof data.readNotificationLoggedIn === "object"
          ? (data.readNotificationLoggedIn as Record<string, unknown>)
          : null;
      if (Array.isArray(resultObj?.errors) && resultObj.errors.length > 0) {
        throw new RedditApiError(`Reddit rejected marking notification read: ${JSON.stringify(resultObj.errors)}`, {
          code: "GQL_ERROR",
        });
      }
      return;
    }
    await this.oauthRequest("POST", read ? "/api/read_message" : "/api/unread_message", {
      form: { id: msg.fullname },
      bucket: 1,
    });
  }

  async markAllInboxRead(): Promise<void> {
    await this.syncSession();
    const tasks: Array<{ label: string; promise: Promise<unknown> }> = [
      {
        label: "inbox messages",
        promise: this.oauthRequest("POST", "/api/read_all_messages", { form: {}, bucket: 1 }),
      },
    ];
    if (this.getRedditSession()) {
      tasks.push({
        label: "bell notifications",
        promise: this.shredditGraphql<Record<string, unknown>>("MarkInboxAsRead", {
          input: { types: ["NOTIFICATIONS"] },
        }).then((data) => {
          const markObj =
            data?.markInboxAsRead && typeof data.markInboxAsRead === "object"
              ? (data.markInboxAsRead as Record<string, unknown>)
              : null;
          if (markObj?.ok === false) {
            throw new RedditApiError("Reddit rejected marking bell notifications as read.", { code: "GQL_ERROR" });
          }
          return data;
        }),
      });
    }

    const results = await Promise.allSettled(tasks.map((t) => t.promise));
    const failures: string[] = [];
    for (let i = 0; i < results.length; i += 1) {
      const r = results[i];
      if (r.status === "rejected") {
        const msg = r.reason instanceof Error ? r.reason.message : String(r.reason);
        failures.push(`${tasks[i].label}: ${msg}`);
      }
    }
    if (failures.length > 0) {
      throw new RedditApiError(
        failures.length < tasks.length
          ? `Partially marked read, but failed for ${failures.join("; ")}`
          : `Failed to mark inbox as read (${failures.join("; ")})`,
        { code: "MARK_ALL_FAILED" },
      );
    }
  }

  // ── Session Status Inspection ───────────────────────────────────────────────

  /**
   * Inspects session status. With `verify: false`, decodes `token_v2` & `reddit_session` locally
   * with ZERO network calls. With `verify: true`, calls `/api/v1/me` live (and checks modhash if needed).
   */
  async getSessionStatus(opts?: { verify?: boolean; signal?: AbortSignal }): Promise<RedditSessionStatus> {
    await this.syncSession(opts?.signal);
    const verify = Boolean(opts?.verify);

    const tv2 = this.getTokenV2();
    const rs = this.getRedditSession();
    const rsCookie = this.jar.get("reddit_session");
    const decTv2 = tv2 ? decodeTokenV2(tv2) : null;
    const decRs = rs ? decodeRedditSession(rs) : null;

    const tokenValid = Boolean(decTv2?.isLoggedIn && (decTv2.exp === 0 || decTv2.expiresInSec > 0));
    const sessionValid = Boolean(
      rs &&
      (decRs
        ? decRs.format === "legacy"
          ? !isCookieExpired(rsCookie)
          : decRs.exp === 0 || decRs.expiresInSec > 0
        : !isCookieExpired(rsCookie)),
    );

    const buildBase = (
      currentTv2: string | null,
      currentDecTv2: DecodedTokenV2 | null,
    ): Omit<RedditSessionStatus, "authenticated" | "verified"> => ({
      source: this.cookieSource,
      cookieCount: this.jar.size,
      hasRedditSession: Boolean(rs),
      hasTokenV2: Boolean(currentTv2),
      hasModhash: Boolean(this.cachedModhash),
      ...(currentDecTv2 && currentDecTv2.exp > 0
        ? {
            tokenV2ExpiresAt: new Date(currentDecTv2.exp * 1000).toISOString(),
            tokenV2ExpiresInSec: currentDecTv2.expiresInSec,
            tokenV2ScopesCount: currentDecTv2.scopes.length,
            ...(currentDecTv2.expiresInSec <= 0 ? { tokenV2Expired: true } : {}),
          }
        : {}),
      ...(decRs
        ? {
            redditSessionFormat: decRs.format,
            ...(decRs.exp > 0
              ? {
                  redditSessionExpiresAt: new Date(decRs.exp * 1000).toISOString(),
                  redditSessionExpiresInSec: decRs.expiresInSec,
                  ...(decRs.expiresInSec <= 0 ? { redditSessionExpired: true } : {}),
                }
              : {}),
          }
        : {}),
      rateLimits: { ...this.rateLimits },
      ...(this.configWarning ? { warning: this.configWarning } : {}),
    });

    if (!verify) {
      return {
        authenticated: tokenValid || sessionValid,
        verified: false,
        ...(this.getCachedUsername() ? { username: this.getCachedUsername()! } : {}),
        ...(this.getUserId() ? { userId: this.getUserId()! } : {}),
        ...buildBase(tv2, decTv2),
      };
    }

    if (!tv2 && !rs) {
      return {
        authenticated: false,
        verified: true,
        ...buildBase(tv2, decTv2),
      };
    }

    try {
      const me = await this.getMe(true, opts?.signal);
      const updatedTv2 = this.getTokenV2();
      const updatedDecTv2 = updatedTv2 ? decodeTokenV2(updatedTv2) : null;
      const userId = typeof me.id === "string" && me.id ? `t2_${me.id}` : (this.getUserId() ?? undefined);
      const createdAt =
        typeof me.created_utc === "number" && me.created_utc > 0
          ? new Date(me.created_utc * 1000).toISOString()
          : undefined;

      return {
        authenticated: true,
        verified: true,
        ...(typeof me.name === "string" && me.name ? { username: me.name } : {}),
        ...(userId ? { userId } : {}),
        ...(typeof me.total_karma === "number" ? { totalKarma: me.total_karma } : {}),
        ...(typeof me.link_karma === "number" ? { postKarma: me.link_karma } : {}),
        ...(typeof me.comment_karma === "number" ? { commentKarma: me.comment_karma } : {}),
        ...(typeof me.inbox_count === "number" ? { inboxCount: me.inbox_count } : {}),
        ...(me.has_mail ? { hasMail: true } : {}),
        ...(me.over_18 ? { over18: true } : {}),
        ...(me.is_mod ? { isMod: true } : {}),
        ...(me.has_verified_email ? { hasVerifiedEmail: true } : {}),
        ...(createdAt ? { accountCreatedAt: createdAt } : {}),
        ...buildBase(updatedTv2, updatedDecTv2),
      };
    } catch (err) {
      if (isAbortError(err)) throw err;
      // Optional modhash probe if OAuth failed while reddit_session exists
      if (rs) {
        await this.fetchModhash(opts?.signal);
      }
      return {
        authenticated: false,
        verified: true,
        ...(this.getUserId() ? { userId: this.getUserId()! } : {}),
        verificationError: redactSecrets(err instanceof Error ? err.message : String(err)),
        ...buildBase(this.getTokenV2(), this.getTokenV2() ? decodeTokenV2(this.getTokenV2()!) : null),
      };
    }
  }
}

let singletonClient: RedditClient | null = null;

export function getRedditClient(): RedditClient {
  if (!singletonClient) {
    singletonClient = new RedditClient();
  }
  return singletonClient;
}

import { cacheKey, readCache, writeCache } from "../util/searchCache";
import {
  getRssCooldownSecondsRemaining,
  releaseRssReservation,
  reserveRssRequestSlot,
  settleRssAfterRequest,
  startRssCooldown,
} from "../util/useRateLimitCooldown";
import { RedditError } from "../RedditApi/errors";
import { RATE_LIMIT_COOLDOWN_SECONDS, type RateLimit } from "../RedditApi/Api";
import { redactSecrets } from "./format";
import {
  countCommentsRecursive,
  parseAtomFeedPosts,
  parseAtomPostThread,
  parseAtomUserActivity,
  parseComment,
  parseCommentTree,
  parseMessage,
  parseMoreChildrenThings,
  parsePost,
  parsePostList,
  parseSubreddit,
  parseUser,
  rebaseCommentDepths,
} from "./parsers";
import {
  REDDIT_USER_AGENT,
  createAbortError,
  getLocalOAuthSnapshot,
  getValidAccessToken,
  isAbortError,
  raceWithAbort,
  refreshRedditAccessToken,
  subscribeAuthChanges,
} from "./redditAuth";
import type {
  CommentSort,
  FeedSort,
  InboxTab,
  MoreCommentsStub,
  PaginatedListing,
  RateLimitInfo,
  RedditActivityItem,
  RedditComment,
  RedditMessage,
  RedditOAuthStatus,
  RedditPost,
  RedditPostThread,
  RedditSubreddit,
  RedditUser,
  TimeRange,
  UserActivityTab,
} from "./types";
import {
  REDDIT_OAUTH,
  REDDIT_WWW,
  encodeSubredditPath,
  normalizeSubreddit,
  normalizeThingFullname,
  normalizeUsername,
  parsePostRef,
} from "./urls";

const DEFAULT_TIMEOUT_MS = 20_000;
const ME_CACHE_TTL_MS = 5 * 60_000;
const MAX_READ_RETRIES = 1;
const MAX_RATE_LIMIT_WAIT_SEC = 10;
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;

export class RedditOAuthApiError extends Error {
  status?: number;
  code?: string;
  url?: string;
  rateLimit?: RateLimitInfo;

  constructor(
    message: string,
    opts?: {
      status?: number;
      code?: string;
      url?: string;
      rateLimit?: RateLimitInfo;
    },
  ) {
    super(redactSecrets(message));
    this.name = "RedditOAuthApiError";
    this.status = opts?.status;
    this.code = opts?.code;
    this.url = opts?.url;
    this.rateLimit = opts?.rateLimit;
  }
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

function buildUrl(
  base: string,
  reqPath: string,
  query?: Record<string, string | number | boolean | undefined>,
  forceRawJson = false,
): URL {
  const expectedBase = new URL(base);
  const normalizedPath = `${base.replace(/\/+$/, "")}/${reqPath.replace(/^\/+/, "")}`;
  let url: URL;
  try {
    url = new URL(normalizedPath);
  } catch {
    throw new RedditOAuthApiError(`Invalid request path: "${reqPath}"`, { status: 400, code: "INVALID_URL" });
  }
  if (url.origin !== expectedBase.origin) {
    throw new RedditOAuthApiError(`Refusing request to unexpected origin "${url.origin}".`, {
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

function classifyOAuthError(opts: {
  status: number;
  parsed: unknown;
  urlPath: string;
  rateLimit?: RateLimitInfo;
}): RedditOAuthApiError {
  const { status, parsed, urlPath, rateLimit } = opts;
  const rec =
    parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  const rawReason = typeof rec?.reason === "string" ? rec.reason.trim() : "";
  const reasonLower = rawReason.toLowerCase();
  const rawMessage = typeof rec?.message === "string" ? rec.message.trim() : "";
  const rawExplanation = typeof rec?.explanation === "string" ? rec.explanation.trim() : "";

  let code = `HTTP_${status}`;
  if (status === 429) code = "RATE_LIMITED";
  else if (status === 401) code = "UNAUTHORIZED";
  else if (reasonLower === "private") code = "SUBREDDIT_PRIVATE";
  else if (reasonLower === "quarantined") code = "SUBREDDIT_QUARANTINED";
  else if (reasonLower === "banned") code = "SUBREDDIT_BANNED";
  else if (status === 404) code = rawReason ? rawReason.toUpperCase() : "NOT_FOUND";
  else if (rawReason) code = rawReason;

  let message: string;
  if (status === 429) {
    message = `Reddit rate limit exceeded. Try again in ${rateLimit?.resetSec ?? "a few"} seconds.`;
  } else if (status === 401) {
    message = "Reddit OAuth session expired or unauthorized. Sign in again in Reddit Account.";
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
    message = `Reddit API returned HTTP ${status} for ${urlPath}`;
  }

  return new RedditOAuthApiError(message, { status, code, url: urlPath, rateLimit });
}

/** Executes `fetch` and reads the full response text under a single AbortController deadline. */
async function fetchTextWithTimeout(
  url: URL | string,
  init: Omit<RequestInit, "signal">,
  timeoutMs: number,
  callerSignal?: AbortSignal,
): Promise<{ res: Response; text: string; contentType: string }> {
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
      throw new RedditOAuthApiError("Reddit response exceeded maximum allowed size.", {
        status: res.status,
        code: "RESPONSE_TOO_LARGE",
      });
    }
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > MAX_RESPONSE_BYTES) {
      throw new RedditOAuthApiError("Reddit response exceeded maximum allowed size.", {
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
      throw new RedditOAuthApiError(`Request timed out after ${Math.round(timeoutMs / 1000)}s.`, {
        code: "TIMEOUT",
      });
    }
    throw err;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", onCallerAbort);
  }
}

export class RedditOAuthClient {
  private cachedMe: { data: Record<string, unknown>; fetchedAt: number } | null = null;
  private inFlightMe: Promise<Record<string, unknown>> | null = null;
  private authGeneration = 0;
  private lastRateLimit: RateLimitInfo | undefined;

  constructor() {
    subscribeAuthChanges(() => {
      this.authGeneration += 1;
      this.cachedMe = null;
      this.inFlightMe = null;
    });
  }

  resetMemoryCache(): void {
    this.authGeneration += 1;
    this.cachedMe = null;
    this.inFlightMe = null;
    this.lastRateLimit = undefined;
  }

  private recordRateLimit(headers: Headers): RateLimitInfo | undefined {
    const remRaw = headers.get("x-ratelimit-remaining");
    const usedRaw = headers.get("x-ratelimit-used");
    const resetRaw = headers.get("x-ratelimit-reset");
    if (remRaw === null && usedRaw === null && resetRaw === null) return undefined;

    const remaining = remRaw !== null ? Number(remRaw) : NaN;
    const used = usedRaw !== null ? Number(usedRaw) : 0;
    const resetSec = resetRaw !== null ? Number(resetRaw) : 0;
    if (!Number.isFinite(remaining)) return undefined;

    const info: RateLimitInfo = {
      remaining,
      used: Number.isFinite(used) ? used : 0,
      resetSec: Number.isFinite(resetSec) ? resetSec : 0,
      updatedAt: new Date().toISOString(),
    };
    this.lastRateLimit = info;
    return info;
  }

  /**
   * Executes an official authenticated request against `https://oauth.reddit.com`.
   * Always sends `raw_json=1` and descriptive `User-Agent`. Never auto-retries non-idempotent POST writes
   * on timeouts, network errors, or 5xx responses (single 401 refresh retry only).
   */
  async oauthRequest<T = unknown>(
    method: "GET" | "POST",
    apiPath: string,
    opts?: {
      query?: Record<string, string | number | boolean | undefined>;
      form?: Record<string, string | number | boolean | undefined>;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const url = buildUrl(REDDIT_OAUTH, apiPath, opts?.query, true);
    const idempotent = method === "GET";
    const maxAttempts = idempotent ? MAX_READ_RETRIES + 1 : 1;
    let didRefreshRetry = false;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const token = await getValidAccessToken(opts?.signal);
      if (!token) {
        throw new RedditOAuthApiError(
          "Sign in with your Reddit account in the Reddit Account command to use this feature.",
          { status: 401, code: "NO_AUTH", url: url.pathname },
        );
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        "User-Agent": REDDIT_USER_AGENT,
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
        // NEVER auto-retry mutating POST writes on uncertain network/timeout failures!
        if (idempotent && attempt < maxAttempts - 1) {
          await sleep(500 * 2 ** attempt, opts?.signal);
          continue;
        }
        throw err instanceof RedditOAuthApiError
          ? err
          : new RedditOAuthApiError(
              `Network error calling Reddit API (${url.pathname}): ${err instanceof Error ? err.message : String(err)}`,
              { code: "NETWORK_ERROR", url: url.pathname },
            );
      }

      const rateLimit = this.recordRateLimit(res.headers);

      // Single 401 refresh retry (request was rejected prior to executing on server)
      if (res.status === 401 && !didRefreshRetry) {
        didRefreshRetry = true;
        try {
          await refreshRedditAccessToken(opts?.signal);
          attempt -= 1;
          continue;
        } catch (refreshErr) {
          if (isAbortError(refreshErr)) throw refreshErr;
          throw new RedditOAuthApiError(
            refreshErr instanceof Error ? refreshErr.message : "Reddit OAuth session expired. Sign in again.",
            { status: 401, code: "UNAUTHORIZED", url: url.pathname, rateLimit },
          );
        }
      }

      // Bounded retries strictly for idempotent GET calls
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
        throw classifyOAuthError({
          status: res.status,
          parsed,
          urlPath: url.pathname,
          rateLimit,
        });
      }

      if (parsed === null) {
        if (res.status === 202 || res.status === 204 || contentType.includes("text/plain")) {
          return { ok: true, status: res.status } as T;
        }
        throw new RedditOAuthApiError(
          `Expected JSON from oauth.reddit.com${url.pathname}, received ${contentType || "unknown"}.`,
          { status: res.status, code: "INVALID_JSON", url: url.pathname, rateLimit },
        );
      }

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const obj = parsed as Record<string, unknown>;
        if (typeof obj.error === "number" && obj.error >= 400) {
          throw classifyOAuthError({
            status: obj.error,
            parsed,
            urlPath: url.pathname,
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
          throw new RedditOAuthApiError(`Reddit API error: ${summary}`, {
            status: res.status,
            code: errCode,
            url: url.pathname,
            rateLimit,
          });
        }
      }

      return parsed as T;
    }

    throw new RedditOAuthApiError(`Request failed after retries (${url.pathname}).`, {
      code: "RETRY_EXHAUSTED",
      url: url.pathname,
    });
  }

  /**
   * Executes an official public Atom RSS feed request (`https://www.reddit.com/...rss`)
   * when the user has not signed in with OAuth. Shares the cross-command RSS request slot
   * and cooldown with existing Search commands to prevent avoidable 429s. Zero cookies, zero HTML scraping.
   */
  private async fetchAtomRss(
    rssPath: string,
    query?: Record<string, string | number | boolean | undefined>,
    signal?: AbortSignal,
  ): Promise<string> {
    const slotToken = reserveRssRequestSlot();
    if (!slotToken) {
      const waitSec = Math.max(1, getRssCooldownSecondsRemaining());
      throw new RedditError(
        "rateLimited",
        `Reddit's public RSS feed is cooling down (~1 req/min). Retry in ${waitSec}s, or sign in via Reddit Account for full OAuth limits.`,
        waitSec,
      );
    }

    const url = buildUrl(REDDIT_WWW, rssPath, query, false);
    let res: Response;
    let text: string;
    try {
      const fetched = await fetchTextWithTimeout(
        url,
        {
          method: "GET",
          headers: {
            "User-Agent": REDDIT_USER_AGENT,
            Accept: "application/atom+xml, application/xml, text/xml",
          },
          redirect: "follow",
        },
        DEFAULT_TIMEOUT_MS,
        signal,
      );
      res = fetched.res;
      text = fetched.text;
    } catch (err) {
      releaseRssReservation(slotToken);
      throw err;
    }

    this.recordRateLimit(res.headers);
    const remRaw = res.headers.get("x-ratelimit-remaining");
    const remaining =
      remRaw !== null && remRaw.trim() !== "" && Number.isFinite(Number(remRaw)) ? Number(remRaw) : undefined;
    const resetRaw = res.headers.get("x-ratelimit-reset");
    const resetParsed =
      resetRaw !== null && resetRaw.trim() !== "" && Number.isFinite(Number(resetRaw)) ? Number(resetRaw) : undefined;
    const reset = resetParsed !== undefined && resetParsed > 0 ? resetParsed : RATE_LIMIT_COOLDOWN_SECONDS;
    const rssRateLimit: RateLimit = { remaining, reset };

    if (res.status === 429) {
      startRssCooldown(reset);
      throw new RedditError(
        "rateLimited",
        `Reddit's public RSS feed is rate limited (~1 req/min). Retry in ${reset}s, or sign in via Reddit Account for full OAuth limits.`,
        reset,
      );
    }

    settleRssAfterRequest(slotToken, rssRateLimit);

    if (res.status === 403) {
      throw new RedditError(
        "blocked",
        "Reddit restricted anonymous access to this feed. Sign in via Reddit Account (official OAuth2) for full access.",
      );
    }
    if (!res.ok) {
      throw new RedditError("network", `Reddit Atom feed responded with HTTP ${res.status}.`);
    }
    return text;
  }

  /** Fetches the signed-in user's profile via `GET /api/v1/me` (StrictMode single-flight safe). */
  async getMe(forceRefresh = false, signal?: AbortSignal): Promise<Record<string, unknown>> {
    if (!forceRefresh && this.cachedMe && Date.now() - this.cachedMe.fetchedAt < ME_CACHE_TTL_MS) {
      return this.cachedMe.data;
    }

    if (!this.inFlightMe || forceRefresh) {
      const gen = this.authGeneration;
      const p = this.oauthRequest<Record<string, unknown>>("GET", "/api/v1/me").then((me) => {
        if (gen === this.authGeneration) {
          this.cachedMe = { data: me, fetchedAt: Date.now() };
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

  /**
   * Fetches Home, Popular, All, or a Subreddit feed.
   * Uses official `oauth.reddit.com` REST JSON when signed in; falls back to Reddit's official
   * public Atom RSS feed (`/r/{sub}/{sort}.rss`) when browsing anonymously.
   */
  async getFeed(opts: {
    target: string;
    sort: FeedSort;
    timeRange?: TimeRange;
    limit?: number;
    after?: string;
    includeNsfw?: boolean;
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditPost>> {
    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));
    const targetLower = opts.target.trim().toLowerCase();
    const token = await getValidAccessToken(opts.signal);

    if (targetLower === "home" && !token) {
      throw new RedditOAuthApiError(
        "Home feed requires signing in with Reddit OAuth. Open the Reddit Account command or switch to Popular or All.",
        { status: 401, code: "NO_AUTH" },
      );
    }

    const effectiveSort: FeedSort = opts.sort === "best" && targetLower !== "home" ? "hot" : opts.sort;
    const timeWindow = effectiveSort === "top" ? (opts.timeRange ?? "day") : undefined;

    if (token) {
      let apiPath: string;
      if (targetLower === "home") apiPath = `/${effectiveSort}.json`;
      else if (targetLower === "popular") apiPath = `/r/popular/${effectiveSort}.json`;
      else if (targetLower === "all") apiPath = `/r/all/${effectiveSort}.json`;
      else {
        const sub = normalizeSubreddit(opts.target, { allowMulti: true });
        apiPath = `/r/${encodeSubredditPath(sub)}/${effectiveSort}.json`;
      }

      const raw = await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>("GET", apiPath, {
        query: {
          limit,
          ...(opts.after ? { after: opts.after } : {}),
          ...(timeWindow ? { t: timeWindow } : {}),
        },
        signal: opts.signal,
      });

      const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
      const items = parsePostList(children, { includeNsfw: opts.includeNsfw });
      const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
      return {
        items,
        after: nextAfter,
        hasMore: Boolean(nextAfter),
        source: "oauth",
      };
    }

    // Anonymous official public Atom RSS fallback (strictly public feeds only)
    const subSlug =
      targetLower === "popular"
        ? "popular"
        : targetLower === "all"
          ? "all"
          : normalizeSubreddit(opts.target, { allowMulti: true });
    const rssPath = `/r/${encodeSubredditPath(subSlug)}/${effectiveSort}.rss`;
    const rssCacheKey = cacheKey(["rss-feed", subSlug, effectiveSort, timeWindow ?? "", limit]);

    if (!opts.forceRefresh) {
      const cached = readCache<RedditPost[]>(rssCacheKey);
      if (cached) {
        return { items: cached.payload, hasMore: false, source: "rss" };
      }
    }

    const xml = await this.fetchAtomRss(
      rssPath,
      {
        limit,
        ...(timeWindow ? { t: timeWindow } : {}),
      },
      opts.signal,
    );
    const items = parseAtomFeedPosts(xml, subSlug);
    writeCache(rssCacheKey, items);
    return { items, hasMore: false, source: "rss" };
  }

  /**
   * Fetches a post and its comment thread.
   * Uses official `oauth.reddit.com/comments/{id}.json` when signed in, or Reddit's official
   * public Atom RSS `/comments/{id}.rss` when anonymous.
   */
  async getPostThread(opts: {
    postRef: string;
    sort?: CommentSort;
    limit?: number;
    depth?: number;
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<RedditPostThread> {
    const ref = parsePostRef(opts.postRef);
    const sort = opts.sort ?? "confidence";
    const limit = Math.min(200, Math.max(10, opts.limit ?? 100));
    const depth = Math.min(8, Math.max(2, opts.depth ?? 6));
    const token = await getValidAccessToken(opts.signal);

    if (token) {
      const payload = await this.oauthRequest<unknown[]>("GET", `/comments/${ref.id}.json`, {
        query: {
          sort,
          limit,
          depth,
          ...(ref.commentId ? { comment: ref.commentId, context: 3 } : {}),
        },
        signal: opts.signal,
      });

      const postListing = payload?.[0] as { data?: { children?: unknown[] } } | undefined;
      const rawPost = postListing?.data?.children?.[0];
      const post = parsePost(rawPost);
      if (!post) {
        throw new RedditOAuthApiError(`Post ${ref.fullname} was not found.`, { status: 404, code: "POST_NOT_FOUND" });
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
        source: "oauth",
      };
    }

    // Anonymous official Atom RSS fallback (`/comments/{id}.rss`)
    const rssCacheKey = cacheKey(["rss-thread", ref.id, sort]);
    if (!opts.forceRefresh) {
      const cached = readCache<RedditPostThread>(rssCacheKey);
      if (cached) {
        return cached.payload;
      }
    }

    const xml = await this.fetchAtomRss(`/comments/${ref.id}.rss`, { sort, limit: 100 }, opts.signal);
    const thread = parseAtomPostThread(xml, ref.id, sort);
    writeCache(rssCacheKey, thread);
    return thread;
  }

  /**
   * Expands collapsed `more` comment stubs using Reddit's official OAuth2 `/api/morechildren`
   * endpoint (and `/comments/{id}.json?comment={parentId}` for `count: 0` continue-thread stubs).
   * Tracks succeeded vs failed IDs, returns newly discovered deeper stubs, and throws when all fail.
   */
  async expandMoreComments(opts: {
    postId: string;
    childrenIds: string[];
    continueThreadParentIds?: string[];
    sort?: CommentSort;
    signal?: AbortSignal;
  }): Promise<{
    comments: RedditComment[];
    moreStubs: MoreCommentsStub[];
    count: number;
    succeededChildrenIds: string[];
    failedChildrenIds: string[];
    succeededContinueIds: string[];
    failedContinueIds: string[];
    succeededIds: string[];
    failedIds: string[];
  }> {
    const sort = opts.sort ?? "confidence";
    const batchChildren = opts.childrenIds
      .map((id) => id.replace(/^t1_/i, "").toLowerCase())
      .filter(Boolean)
      .slice(0, 20);
    const batchContinue = (opts.continueThreadParentIds ?? [])
      .map((id) => id.replace(/^t1_/i, "").toLowerCase())
      .filter(Boolean)
      .slice(0, 2);

    const batchChildrenSet = new Set(batchChildren);
    const batchContinueSet = new Set(batchContinue);

    const collected: RedditComment[] = [];
    const moreStubs: MoreCommentsStub[] = [];
    const seenComments = new Set<string>();
    const succeededChildrenIds: string[] = [];
    const failedChildrenIds: string[] = [];
    const succeededContinueIds: string[] = [];
    const failedContinueIds: string[] = [];
    let firstError: unknown = null;

    // 1. Official OAuth `POST /api/morechildren` for standard `more` child IDs
    if (batchChildren.length > 0) {
      try {
        const res = await this.oauthRequest<{ json?: { data?: { things?: unknown[] } } }>("POST", "/api/morechildren", {
          form: {
            api_type: "json",
            link_id: `t3_${opts.postId}`,
            children: batchChildren.join(","),
            sort,
            limit_children: false,
          },
          signal: opts.signal,
        });
        const things = Array.isArray(res?.json?.data?.things) ? res.json.data.things : [];
        const parsed = parseMoreChildrenThings(things);
        for (const c of parsed.comments) {
          if (!seenComments.has(c.fullname)) {
            seenComments.add(c.fullname);
            collected.push(c);
          }
        }
        for (const stub of parsed.moreStubs) {
          if (stub.isContinueThread) {
            // Preserve continue-thread stubs even when `parentId` is a newly fetched comment from
            // `batchChildren`: `/api/morechildren` fetched the comment itself, not its deep continuation.
            const pClean = stub.parentId.replace(/^t1_/i, "").toLowerCase();
            if (pClean && !batchContinueSet.has(pClean)) moreStubs.push(stub);
          } else {
            const remaining = stub.childrenIds.filter(
              (cid) => !batchChildrenSet.has(cid.replace(/^t1_/i, "").toLowerCase()),
            );
            if (remaining.length > 0) moreStubs.push({ ...stub, childrenIds: remaining });
          }
        }
        succeededChildrenIds.push(...batchChildren);
      } catch (err) {
        if (isAbortError(err)) throw err;
        failedChildrenIds.push(...batchChildren);
        firstError = err;
      }
    }

    // 2. Official OAuth `GET /comments/{id}.json?comment={parentId}` for deep continue-thread stubs
    if (batchContinue.length > 0) {
      const results = await Promise.allSettled(
        batchContinue.map(async (parentCid) => {
          const payload = await this.oauthRequest<unknown[]>("GET", `/comments/${opts.postId}.json`, {
            query: { comment: parentCid, depth: 6, limit: 60, sort },
            signal: opts.signal,
          });
          const listing = payload?.[1] as { data?: { children?: unknown[] } } | undefined;
          return {
            parentCid,
            children: Array.isArray(listing?.data?.children) ? listing.data.children : [],
          };
        }),
      );

      if (opts.signal?.aborted) {
        throw createAbortError(opts.signal);
      }

      for (let i = 0; i < results.length; i += 1) {
        const res = results[i];
        const parentCid = batchContinue[i];
        if (res.status !== "fulfilled") {
          failedContinueIds.push(parentCid);
          if (!firstError) firstError = res.reason;
          continue;
        }
        succeededContinueIds.push(parentCid);
        const tree = parseCommentTree(res.value.children, { maxDepth: 5, maxComments: 60 });
        for (const c of tree.comments) {
          if (!seenComments.has(c.fullname)) {
            seenComments.add(c.fullname);
            collected.push(c);
          }
        }
        for (const stub of tree.moreStubs) {
          const pClean = stub.parentId.replace(/^t1_/i, "").toLowerCase();
          if (stub.isContinueThread) {
            if (pClean && pClean !== parentCid && !batchContinueSet.has(pClean)) moreStubs.push(stub);
          } else {
            const remaining = stub.childrenIds.filter(
              (cid) => !batchChildrenSet.has(cid.replace(/^t1_/i, "").toLowerCase()),
            );
            if (remaining.length > 0) moreStubs.push({ ...stub, childrenIds: remaining });
          }
        }
      }
    }

    const succeededIds = [...succeededChildrenIds, ...succeededContinueIds];
    const failedIds = [...failedChildrenIds, ...failedContinueIds];

    if (succeededIds.length === 0 && failedIds.length > 0) {
      throw firstError instanceof Error
        ? firstError
        : new RedditOAuthApiError("Failed to load more comments.", { code: "EXPAND_COMMENTS_FAILED" });
    }

    return {
      comments: collected,
      moreStubs,
      count: countCommentsRecursive(collected),
      succeededChildrenIds,
      failedChildrenIds,
      succeededContinueIds,
      failedContinueIds,
      succeededIds,
      failedIds,
    };
  }

  /**
   * Fetches community info via official OAuth `/r/{sub}/about.json`.
   * NEVER writes private/restricted/authenticated subreddit details to plaintext `Cache`.
   */
  async getSubredditInfo(subreddit: string, signal?: AbortSignal): Promise<RedditSubreddit> {
    const sub = normalizeSubreddit(subreddit, { allowMulti: false });
    const raw = await this.oauthRequest<unknown>("GET", `/r/${encodeSubredditPath(sub)}/about.json`, { signal });
    const parsed = parseSubreddit(raw);
    if (!parsed) {
      throw new RedditOAuthApiError(`Subreddit r/${sub} not found.`, { status: 404, code: "SUBREDDIT_NOT_FOUND" });
    }
    return parsed;
  }

  /** Fetches a Reddit user profile (via OAuth `/user/{u}/about.json`, or basic profile stub when anonymous). */
  async getUserProfile(username: string, signal?: AbortSignal): Promise<RedditUser> {
    const clean = normalizeUsername(username);
    const token = await getValidAccessToken(signal);
    if (!token) {
      return {
        username: clean,
        url: `https://www.reddit.com/user/${clean}`,
      };
    }

    const raw = await this.oauthRequest<unknown>("GET", `/user/${encodeURIComponent(clean)}/about.json`, { signal });
    const user = parseUser(raw);
    if (!user) {
      throw new RedditOAuthApiError(`User u/${clean} not found.`, { status: 404, code: "USER_NOT_FOUND" });
    }
    return user;
  }

  /**
   * Fetches user activity (`overview`, `submitted`, `comments`) or private self tabs (`saved`, `upvoted`).
   * Uses OAuth JSON when signed in, or official public Atom RSS (`/user/{u}/{tab}.rss`) for public tabs when anonymous.
   */
  async getUserActivity(opts: {
    username?: string;
    tab: UserActivityTab;
    sort?: "new" | "hot" | "top";
    limit?: number;
    after?: string;
    forceRefresh?: boolean;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditActivityItem>> {
    const token = await getValidAccessToken(opts.signal);
    const isPrivateTab = opts.tab === "saved" || opts.tab === "upvoted";

    let targetUser = opts.username?.trim() ? normalizeUsername(opts.username) : null;
    if (!targetUser || isPrivateTab) {
      if (!token) {
        throw new RedditOAuthApiError(`Viewing ${opts.tab} requires signing in via the Reddit Account command.`, {
          status: 401,
          code: "NO_AUTH",
        });
      }
      const me = await this.getMe(false, opts.signal);
      const selfName = typeof me?.name === "string" ? me.name.trim() : null;
      if (!selfName) {
        throw new RedditOAuthApiError("Could not determine signed-in username. Verify your Reddit Account.", {
          status: 401,
          code: "NO_AUTH",
        });
      }
      targetUser = selfName;
    }

    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));

    if (token) {
      const raw = await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
        "GET",
        `/user/${encodeURIComponent(targetUser)}/${opts.tab}.json`,
        {
          query: {
            sort: opts.sort ?? "new",
            limit,
            ...(opts.after ? { after: opts.after } : {}),
          },
          signal: opts.signal,
        },
      );

      const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
      const items: RedditActivityItem[] = [];
      for (const child of children) {
        const rec = child && typeof child === "object" ? (child as Record<string, unknown>) : null;
        if (rec?.kind === "t3") {
          const post = parsePost(child);
          if (post) items.push({ kind: "post", post });
        } else if (rec?.kind === "t1") {
          const comment = parseComment(child, 0);
          if (comment) {
            rebaseCommentDepths([comment], 0);
            items.push({ kind: "comment", comment });
          }
        }
      }

      const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
      return { items, after: nextAfter, hasMore: Boolean(nextAfter), source: "oauth" };
    }

    // Anonymous official Atom RSS fallback for public user tabs (strictly public profiles only)
    const rssPath =
      opts.tab === "overview"
        ? `/user/${encodeURIComponent(targetUser)}.rss`
        : `/user/${encodeURIComponent(targetUser)}/${opts.tab}.rss`;
    const rssSort = opts.sort ?? "new";
    const rssCacheKey = cacheKey(["rss-user", targetUser, opts.tab, rssSort, limit]);
    if (!opts.forceRefresh) {
      const cached = readCache<RedditActivityItem[]>(rssCacheKey);
      if (cached) {
        return { items: cached.payload, hasMore: false, source: "rss" };
      }
    }

    const xml = await this.fetchAtomRss(rssPath, { limit, sort: rssSort }, opts.signal);
    const items = parseAtomUserActivity(xml);
    writeCache(rssCacheKey, items);
    return { items, hasMore: false, source: "rss" };
  }

  /** Fetches the signed-in user's OAuth subscriptions (`/subreddits/mine/subscriber.json`). */
  async getSubscriptions(opts?: {
    limit?: number;
    after?: string;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditSubreddit>> {
    const limit = Math.min(100, Math.max(1, opts?.limit ?? 50));
    const raw = await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
      "GET",
      "/subreddits/mine/subscriber.json",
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
    return { items, after: nextAfter, hasMore: Boolean(nextAfter), source: "oauth" };
  }

  /** Fetches the signed-in user's OAuth inbox (`/message/{inbox|unread|comments|messages}.json`). */
  async getInbox(opts: {
    where: InboxTab;
    limit?: number;
    after?: string;
    signal?: AbortSignal;
  }): Promise<PaginatedListing<RedditMessage>> {
    const limit = Math.min(50, Math.max(1, opts.limit ?? 25));
    const raw = await this.oauthRequest<{ data?: { children?: unknown[]; after?: string | null } }>(
      "GET",
      `/message/${opts.where}.json`,
      {
        query: {
          limit,
          ...(opts.after ? { after: opts.after } : {}),
        },
        signal: opts.signal,
      },
    );

    const children = Array.isArray(raw?.data?.children) ? raw.data.children : [];
    const items: RedditMessage[] = [];
    const seen = new Set<string>();
    for (const child of children) {
      const msg = parseMessage(child);
      if (msg && !seen.has(msg.fullname)) {
        seen.add(msg.fullname);
        items.push(msg);
      }
    }
    const nextAfter = typeof raw?.data?.after === "string" && raw.data.after ? raw.data.after : undefined;
    return { items, after: nextAfter, hasMore: Boolean(nextAfter), source: "oauth" };
  }

  // ── Official OAuth2 Mutations (NEVER auto-retried on uncertain timeouts!) ───

  async vote(target: string, dir: 1 | -1 | 0): Promise<void> {
    const fullname = normalizeThingFullname(target, "t3");
    await this.oauthRequest("POST", "/api/vote", { form: { id: fullname, dir } });
  }

  async setSaved(target: string, save: boolean): Promise<void> {
    const fullname = normalizeThingFullname(target, "t3");
    await this.oauthRequest("POST", save ? "/api/save" : "/api/unsave", { form: { id: fullname } });
  }

  async replyComment(target: string, text: string): Promise<{ fullname?: string; permalink?: string }> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new RedditOAuthApiError("Reply text cannot be empty.", { status: 400, code: "EMPTY_REPLY" });
    }
    const fullname = normalizeThingFullname(target, "t3");
    const res = await this.oauthRequest<{
      json?: { data?: { things?: Array<{ data?: { name?: string; permalink?: string } }> } };
    }>("POST", "/api/comment", {
      form: { api_type: "json", thing_id: fullname, text: trimmed },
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
    });
  }

  async markMessageRead(msg: RedditMessage, read: boolean): Promise<void> {
    await this.oauthRequest("POST", read ? "/api/read_message" : "/api/unread_message", {
      form: { id: msg.fullname },
    });
  }

  async markAllInboxRead(): Promise<void> {
    await this.oauthRequest("POST", "/api/read_all_messages", { form: {} });
  }

  // ── Account Status Inspection ───────────────────────────────────────────────

  async getAccountStatus(opts?: { verify?: boolean; signal?: AbortSignal }): Promise<RedditOAuthStatus> {
    const local = await getLocalOAuthSnapshot();
    const verify = Boolean(opts?.verify);

    if (!verify || !local.signedIn) {
      const cachedName = typeof this.cachedMe?.data?.name === "string" ? this.cachedMe.data.name : undefined;
      return {
        ...local,
        verified: false,
        ...(cachedName ? { username: cachedName } : {}),
        ...(this.lastRateLimit ? { rateLimit: this.lastRateLimit } : {}),
      };
    }

    try {
      const me = await this.getMe(true, opts?.signal);
      const updatedLocal = await getLocalOAuthSnapshot();
      const userId = typeof me.id === "string" && me.id ? `t2_${me.id}` : undefined;
      const createdAt =
        typeof me.created_utc === "number" && me.created_utc > 0
          ? new Date(me.created_utc * 1000).toISOString()
          : undefined;

      return {
        ...updatedLocal,
        verified: true,
        ...(typeof me.name === "string" && me.name ? { username: me.name } : {}),
        ...(userId ? { userId } : {}),
        ...(typeof me.total_karma === "number" ? { totalKarma: me.total_karma } : {}),
        ...(typeof me.link_karma === "number" ? { postKarma: me.link_karma } : {}),
        ...(typeof me.comment_karma === "number" ? { commentKarma: me.comment_karma } : {}),
        ...(typeof me.inbox_count === "number" ? { inboxCount: me.inbox_count } : {}),
        ...(me.has_mail ? { hasMail: true } : {}),
        ...(me.is_mod ? { isMod: true } : {}),
        ...(me.has_verified_email ? { hasVerifiedEmail: true } : {}),
        ...(createdAt ? { accountCreatedAt: createdAt } : {}),
        ...(this.lastRateLimit ? { rateLimit: this.lastRateLimit } : {}),
      };
    } catch (err) {
      if (isAbortError(err)) throw err;
      const updatedLocal = await getLocalOAuthSnapshot();
      return {
        ...updatedLocal,
        verified: true,
        verificationError: redactSecrets(err instanceof Error ? err.message : String(err)),
        ...(this.lastRateLimit ? { rateLimit: this.lastRateLimit } : {}),
      };
    }
  }
}

let singletonClient: RedditOAuthClient | null = null;

export function getRedditOAuthClient(): RedditOAuthClient {
  if (!singletonClient) {
    singletonClient = new RedditOAuthClient();
  }
  return singletonClient;
}

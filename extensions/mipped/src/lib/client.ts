import * as cheerio from "cheerio";
import { getPreferenceValues } from "@raycast/api";
import { getCachedCategories, setCachedCategories } from "./cache";
import { resolveSessionConfig } from "./cookies";
import { MippedError, createAbortError, isAbortError, raceWithAbort } from "./errors";
import { MippedHttp } from "./http";
import {
  extractPageAuthMeta,
  extractXenForoErrorMessage,
  parseAlertsPage,
  parseBookmarksPage,
  parseDirectMessageThread,
  parseDirectMessagesList,
  parseForumCategories,
  parseForumPage,
  parseLatestActivity,
  parseMaxPage,
  parsePostArticle,
  parseRussianDateDaysAgo,
  parseSearchResults,
  parseTagsPage,
  parseThreadList,
  parseThreadPage,
  parseUserStatsHtml,
  parseWatchedForums,
} from "./parser";
import type {
  ActivityFeedItem,
  AlertItem,
  BookmarkItem,
  DirectMessageSummary,
  DirectMessageThread,
  ExtensionPreferences,
  ForumCategory,
  ForumPageData,
  ForumPost,
  ResolvedSessionConfig,
  SearchItem,
  SearchResponseData,
  SessionStatus,
  SpoilersMode,
  TagSummary,
  ThreadInfo,
  ThreadSummary,
  UserProfile,
} from "./types";
import {
  FORUM_BASE,
  absolutizeUrl,
  buildForumPageUrl,
  buildThreadPageUrl,
  extractConversationId,
  extractPostId,
  normalizeForumUrlDirect,
  normalizeThreadRef,
} from "./urls";

const CATEGORIES_MEM_TTL_MS = 10 * 60 * 1000;
const SEARCH_URL_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_SEARCH_CACHE_ENTRIES = 24;
const MAX_POST_THREAD_CACHE_ENTRIES = 64;

function safeDecodePathSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export interface ThreadPageBundle {
  html: string;
  finalUrl: string;
  info: ThreadInfo;
  posts: ForumPost[];
  loggedIn: boolean;
}

export type WhatsNewSource = "posts" | "latest" | "latest_activity" | "watched_threads" | "watched_forums";

export interface WhatsNewResult {
  source: WhatsNewSource;
  page: number;
  total_pages: number;
  threads?: ThreadSummary[];
  activity?: ActivityFeedItem[];
  forums?: ForumCategory[];
}

export class MippedClient {
  private http = new MippedHttp();
  private csrfToken = "";
  private loggedIn = false;
  private username?: string;
  private userId?: number;
  private sessionEpoch = 0;

  private inFlightCsrf: Promise<string> | null = null;
  private inFlightCategories: Promise<ForumCategory[]> | null = null;
  private categoriesMemCache: { items: ForumCategory[]; expiresAt: number } | null = null;
  private searchUrlCache = new Map<string, { searchUrl: string; expiresAt: number }>();
  private postThreadUrlCache = new Map<number, string>();

  getDefaultSpoilersMode(): SpoilersMode {
    try {
      const prefs = getPreferenceValues<ExtensionPreferences>();
      const mode = prefs.defaultSpoilersMode;
      if (mode === "expand" || mode === "none" || mode === "summary") return mode;
    } catch {
      // Fallback when preferences are unavailable in standalone tests.
    }
    return "summary";
  }

  private getPreferencesSafe(): ExtensionPreferences {
    return getPreferenceValues<ExtensionPreferences>();
  }

  async syncSession(): Promise<ResolvedSessionConfig> {
    const prefs = this.getPreferencesSafe();
    const resolved = await resolveSessionConfig(prefs);
    const changed = this.http.syncSession(resolved);
    if (changed) {
      this.sessionEpoch += 1;
      this.csrfToken = "";
      this.loggedIn = false;
      this.username = undefined;
      this.userId = undefined;
      this.inFlightCsrf = null;
      this.categoriesMemCache = null;
      this.searchUrlCache.clear();
    }
    return resolved;
  }

  private async fetchHtmlInternal(
    url: string,
    opts?: {
      params?: Record<string, string | number | boolean | undefined>;
      signal?: AbortSignal;
      syncFirst?: boolean;
    },
  ): Promise<{ html: string; finalUrl: string; status: number; loggedIn: boolean }> {
    if (opts?.syncFirst !== false) {
      await this.syncSession();
    }
    const epoch = this.sessionEpoch;
    const res = await this.http.request(url, {
      method: "GET",
      params: opts?.params,
      idempotent: true,
      signal: opts?.signal,
    });

    if (res.status >= 400) {
      const xfMsg = extractXenForoErrorMessage(res.text);
      if (res.status === 404) {
        throw new MippedError(xfMsg || `Page not found on Mipped (HTTP 404).`, {
          code: "NOT_FOUND",
          status: res.status,
          url: res.finalUrl,
        });
      }
      if (res.status === 403 || res.status === 401) {
        throw new MippedError(xfMsg || `Sign-in required to access this Mipped page (HTTP ${res.status}).`, {
          code: "AUTH_REQUIRED",
          status: res.status,
          url: res.finalUrl,
        });
      }
      if (res.status === 429) {
        throw new MippedError(xfMsg || "Mipped temporarily rate-limited requests (HTTP 429).", {
          code: "RATE_LIMITED",
          status: res.status,
          url: res.finalUrl,
        });
      }
      throw new MippedError(xfMsg || `Mipped returned HTTP ${res.status}.`, {
        code: "HTTP_ERROR",
        status: res.status,
        url: res.finalUrl,
      });
    }

    const meta = extractPageAuthMeta(res.text);
    if (epoch === this.sessionEpoch) {
      if (meta.csrf) this.csrfToken = meta.csrf;
      this.loggedIn = meta.loggedIn;
      if (meta.username) this.username = meta.username;
      if (meta.userId) this.userId = meta.userId;
    }

    return { html: res.text, finalUrl: res.finalUrl, status: res.status, loggedIn: meta.loggedIn };
  }

  /**
   * StrictMode-safe deduplicated CSRF fetcher.
   * Never passes a caller's AbortSignal into the shared promise; wraps caller wait with `raceWithAbort`.
   */
  private async ensureCsrf(forceRefresh = false, signal?: AbortSignal): Promise<string> {
    await this.syncSession();
    if (this.csrfToken && !forceRefresh) {
      return this.csrfToken;
    }

    const epoch = this.sessionEpoch;
    if (!this.inFlightCsrf || forceRefresh) {
      const shared = this.fetchHtmlInternal(FORUM_BASE, { syncFirst: false })
        .then(() => {
          if (epoch !== this.sessionEpoch) {
            throw new MippedError("Session changed while refreshing CSRF token.", { code: "CSRF_ERROR" });
          }
          if (!this.csrfToken) {
            throw new MippedError("Could not obtain XenForo _xfToken CSRF token from mipped.com.", {
              code: "CSRF_ERROR",
            });
          }
          return this.csrfToken;
        })
        .finally(() => {
          if (this.inFlightCsrf === shared) {
            this.inFlightCsrf = null;
          }
        });
      shared.catch(() => {});
      this.inFlightCsrf = shared;
    }

    return raceWithAbort(this.inFlightCsrf, signal);
  }

  private parseJsonResponseOrThrow(
    res: { status: number; text: string; finalUrl: string },
    isWrite: boolean,
  ): Record<string, unknown> {
    let parsed: Record<string, unknown> | null = null;
    try {
      const raw = JSON.parse(res.text) as unknown;
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        parsed = raw as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }

    // ALWAYS reject HTTP >= 400 (especially on writes — never treat error HTML as success!).
    if (res.status >= 400) {
      const errorsList = Array.isArray(parsed?.errors) ? parsed.errors.map(String).filter(Boolean) : [];
      const jsonMsg =
        errorsList.join("; ") ||
        (typeof parsed?.message === "string" && parsed.message.trim() ? parsed.message.trim() : "");
      const htmlMsg = !jsonMsg ? extractXenForoErrorMessage(res.text) : null;
      const combined = jsonMsg || htmlMsg || `Mipped rejected the request (HTTP ${res.status}).`;

      const isSecurityTokenErr = /security error|csrf|_xfToken|токен безопасности|ошибка безопасности/i.test(combined);
      if (isSecurityTokenErr) {
        this.csrfToken = "";
        throw new MippedError(combined, {
          code: "CSRF_ERROR",
          status: res.status,
          url: res.finalUrl,
        });
      }
      if (
        res.status === 401 ||
        res.status === 403 ||
        /вы должны войти|must be logged in|недостаточно прав/i.test(combined)
      ) {
        throw new MippedError(combined, {
          code: "AUTH_REQUIRED",
          status: res.status,
          url: res.finalUrl,
        });
      }
      if (res.status === 429) {
        throw new MippedError(combined, {
          code: "RATE_LIMITED",
          status: res.status,
          url: res.finalUrl,
        });
      }
      throw new MippedError(combined, {
        code: "XENFORO_ERROR",
        status: res.status,
        url: res.finalUrl,
      });
    }

    if (!parsed) {
      const htmlMsg = extractXenForoErrorMessage(res.text);
      if (isWrite || htmlMsg) {
        throw new MippedError(htmlMsg || "Mipped returned an unexpected HTML page instead of a JSON confirmation.", {
          code: htmlMsg && /signed in|войти/i.test(htmlMsg) ? "AUTH_REQUIRED" : "XENFORO_ERROR",
          status: res.status,
          url: res.finalUrl,
        });
      }
      return {};
    }

    if (parsed.status === "error" || (Array.isArray(parsed.errors) && parsed.errors.length > 0)) {
      const msg = Array.isArray(parsed.errors)
        ? parsed.errors.map(String).join("; ")
        : typeof parsed.message === "string"
          ? parsed.message
          : "XenForo rejected the request.";
      if (/security error|csrf|токен безопасности|ошибка безопасности/i.test(msg)) {
        this.csrfToken = "";
        throw new MippedError(msg, { code: "CSRF_ERROR", status: res.status, url: res.finalUrl });
      }
      if (/вы должны войти|must be logged in|недостаточно прав|you must be logged in/i.test(msg)) {
        throw new MippedError(msg, { code: "AUTH_REQUIRED", status: res.status, url: res.finalUrl });
      }
      throw new MippedError(msg, { code: "XENFORO_ERROR", status: res.status, url: res.finalUrl });
    }

    return parsed;
  }

  private async xfJsonGet(
    pathOrUrl: string,
    extraParams?: Record<string, string | number | boolean | undefined>,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const run = async (token: string) =>
      this.http.request(pathOrUrl, {
        method: "GET",
        params: {
          ...extraParams,
          _xfResponseType: "json",
          _xfWithData: "1",
          _xfToken: token,
        },
        headers: {
          "x-requested-with": "XMLHttpRequest",
          accept: "application/json, text/plain, */*",
        },
        idempotent: true,
        signal,
      });

    let res = await run(await this.ensureCsrf(false, signal));
    if (res.status === 400 || res.status === 403) {
      const freshToken = await this.ensureCsrf(true, signal);
      res = await run(freshToken);
    }
    return this.parseJsonResponseOrThrow(res, false);
  }

  /**
   * Executes a XenForo JSON POST.
   * Non-idempotent writes (`idempotent: false`, default) NEVER auto-retry and ALWAYS
   * reject HTTP >= 400 or non-JSON error HTML responses.
   */
  private async xfJsonPost(
    pathOrUrl: string,
    fields: Array<[string, string]>,
    opts?: {
      requestUri?: string;
      idempotent?: boolean;
      signal?: AbortSignal;
    },
  ): Promise<Record<string, unknown>> {
    const idempotent = opts?.idempotent ?? false;
    const requestUri = opts?.requestUri ?? "/f/";

    const run = async (token: string) => {
      const form = new URLSearchParams();
      for (const [k, v] of fields) form.append(k, v);
      form.append("_xfToken", token);
      form.append("_xfResponseType", "json");
      form.append("_xfWithData", "1");
      form.append("_xfRequestUri", requestUri);
      return this.http.request(pathOrUrl, {
        method: "POST",
        body: form,
        headers: {
          "x-requested-with": "XMLHttpRequest",
          accept: "application/json, text/plain, */*",
          "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
          referer: absolutizeUrl(requestUri),
        },
        idempotent,
        retries: idempotent ? 1 : 0,
        signal: opts?.signal,
      });
    };

    const token = await this.ensureCsrf(false, opts?.signal);
    let res = await run(token);

    // Only allow a CSRF refresh retry for explicitly idempotent read-only POSTs (like /search/search).
    if (idempotent && (res.status === 400 || res.status === 403)) {
      const freshToken = await this.ensureCsrf(true, opts?.signal);
      res = await run(freshToken);
    }

    return this.parseJsonResponseOrThrow(res, !idempotent);
  }

  // ── 1. Session & Auth ─────────────────────────────────────────────────────

  async getSessionStatus(verifyLive = true, signal?: AbortSignal): Promise<SessionStatus> {
    const resolved = await this.syncSession();

    const baseInfo = {
      cookie_source: resolved.source,
      cookie_source_label: resolved.sourceLabel,
      cookie_names: resolved.cookieNames,
      has_auth_cookies: resolved.hasAuthCookies,
      has_cf_clearance: resolved.hasCfClearance,
      user_agent_source: resolved.userAgentSource,
      ...(resolved.proxyDisplay ? { proxy_display: resolved.proxyDisplay, proxy_source: resolved.proxySource } : {}),
      has_saved_local_storage: resolved.hasSavedLocalStorage,
      preference_overrides_saved: resolved.preferenceOverridesSaved,
      rotated_overlay_count: resolved.rotatedOverlayCount,
      ...(resolved.warning ? { warning: resolved.warning } : {}),
    };

    if (!verifyLive && this.csrfToken) {
      return {
        logged_in: this.loggedIn,
        ...(this.username ? { username: this.username } : {}),
        ...(this.userId ? { user_id: this.userId } : {}),
        ...baseInfo,
      };
    }

    const { html } = await this.fetchHtmlInternal(FORUM_BASE, { signal, syncFirst: false });
    const meta = extractPageAuthMeta(html);
    if (!meta.loggedIn) {
      return {
        logged_in: false,
        ...baseInfo,
      };
    }

    let prof: UserProfile | null = null;
    let unreadAlerts = 0;
    let unreadDms = 0;

    try {
      const vm = await this.xfJsonGet(`${FORUM_BASE}account/visitor-menu`, undefined, signal);
      const htmlObj = vm.html as { content?: string } | undefined;
      const visitor = (vm.visitor as Record<string, unknown> | undefined) ?? {};
      const content = typeof htmlObj?.content === "string" ? htmlObj.content : "";
      if (content) {
        prof = parseUserStatsHtml(content);
      }
      unreadAlerts = Number(String(visitor.alerts_unviewed ?? "0").replace(/[^\d]/g, "") || 0);
      unreadDms = Number(String(visitor.conversations_unread ?? "0").replace(/[^\d]/g, "") || 0);

      if (prof?.user_id && !prof.registered_date) {
        try {
          const tt = await this.xfJsonGet(`${FORUM_BASE}members/${prof.user_id}/`, { tooltip: "true" }, signal);
          const ttHtmlObj = tt.html as { content?: string } | undefined;
          const ttHtml = typeof ttHtmlObj?.content === "string" ? ttHtmlObj.content : "";
          if (ttHtml) {
            const ttProf = parseUserStatsHtml(ttHtml);
            prof.registered_date = ttProf.registered_date;
            prof.days_registered = parseRussianDateDaysAgo(ttProf.registered_date);
            prof.messages = ttProf.messages || prof.messages;
            prof.reactions = ttProf.reactions || prof.reactions;
            prof.reputation = ttProf.reputation || prof.reputation;
            prof.points = ttProf.points || prof.points;
          }
        } catch (err) {
          if (isAbortError(err)) throw err;
        }
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
    }

    const username = prof && prof.username !== "Unknown" ? prof.username : meta.username;
    const userId = prof?.user_id || meta.userId;
    if (username) this.username = username;
    if (userId) this.userId = userId;

    return {
      logged_in: true,
      ...(username ? { username } : {}),
      ...(userId ? { user_id: userId } : {}),
      ...(prof?.user_title ? { user_title: prof.user_title } : {}),
      ...(prof
        ? {
            stats: {
              messages: prof.messages,
              reactions: prof.reactions,
              reputation: prof.reputation,
              points: prof.points,
              ...(prof.registered_date ? { registered_date: prof.registered_date } : {}),
              ...(prof.days_registered !== undefined ? { days_registered: prof.days_registered } : {}),
            },
          }
        : {}),
      unread: {
        alerts: unreadAlerts,
        direct_messages: unreadDms,
      },
      ...baseInfo,
    };
  }

  // ── 2. Categories, Forums, What's New & Tags ──────────────────────────────

  async listCategories(
    forceRefresh = false,
    signal?: AbortSignal,
  ): Promise<{ items: ForumCategory[]; cached: boolean }> {
    await this.syncSession();

    if (!forceRefresh && this.categoriesMemCache && this.categoriesMemCache.expiresAt > Date.now()) {
      return { items: this.categoriesMemCache.items, cached: true };
    }

    if (!forceRefresh) {
      const diskCached = getCachedCategories();
      if (diskCached && diskCached.data.length > 0) {
        this.categoriesMemCache = { items: diskCached.data, expiresAt: Date.now() + CATEGORIES_MEM_TTL_MS };
        return { items: diskCached.data, cached: true };
      }
    }

    if (!this.inFlightCategories || forceRefresh) {
      const shared = this.fetchHtmlInternal(FORUM_BASE, { syncFirst: false })
        .then(({ html }) => {
          const items = parseForumCategories(html);
          if (items.length > 0) {
            this.categoriesMemCache = { items, expiresAt: Date.now() + CATEGORIES_MEM_TTL_MS };
            setCachedCategories(items);
          }
          return items;
        })
        .finally(() => {
          if (this.inFlightCategories === shared) {
            this.inFlightCategories = null;
          }
        });
      shared.catch(() => {});
      this.inFlightCategories = shared;
    }

    const items = await raceWithAbort(this.inFlightCategories, signal);
    return { items, cached: false };
  }

  async resolveForumRef(ref: string | number, signal?: AbortSignal): Promise<{ url: string; nodeId: number | null }> {
    const direct = normalizeForumUrlDirect(ref);
    if (direct && direct.nodeId) return direct;

    const { items: cats } = await this.listCategories(false, signal);
    const needle = String(ref).trim().toLowerCase();

    for (const c of cats) {
      if (c.slug.toLowerCase() === needle || (direct && c.url.replace(/\/+$/, "") === direct.url.replace(/\/+$/, ""))) {
        return { url: c.url, nodeId: c.node_id || null };
      }
    }
    for (const c of cats) {
      if (c.title.toLowerCase() === needle) {
        return { url: c.url, nodeId: c.node_id || null };
      }
    }
    if (direct) return direct;
    throw new MippedError(`Forum "${ref}" was not found.`, { code: "NOT_FOUND" });
  }

  async getForumPage(opts: {
    forum: string | number;
    page?: number;
    order?: string;
    direction?: string;
    prefixId?: number;
    signal?: AbortSignal;
  }): Promise<ForumPageData> {
    const resolved = await this.resolveForumRef(opts.forum, opts.signal);
    const page = Math.max(1, opts.page ?? 1);
    const params: Record<string, string | number | undefined> = {};
    if (opts.order) params.order = opts.order;
    if (opts.direction) params.direction = opts.direction;
    if (opts.prefixId && opts.prefixId > 0) params.prefix_id = opts.prefixId;

    const { html } = await this.fetchHtmlInternal(buildForumPageUrl(resolved.url, page), {
      params,
      signal: opts.signal,
    });
    const parsed = parseForumPage(html);
    return {
      forum_title: parsed.forum_title,
      node_id: parsed.node_id ?? resolved.nodeId ?? undefined,
      url: resolved.url,
      page,
      total_pages: parsed.total_pages,
      subforums: parsed.subforums,
      prefixes: parsed.prefixes,
      threads: parsed.threads,
      is_watched: parsed.is_watched,
    };
  }

  async getWhatsNew(source: WhatsNewSource, page = 1, signal?: AbortSignal): Promise<WhatsNewResult> {
    const routes: Record<WhatsNewSource, string> = {
      posts: `${FORUM_BASE}whats-new/posts/`,
      latest: `${FORUM_BASE}whats-new/`,
      latest_activity: `${FORUM_BASE}whats-new/latest-activity`,
      watched_threads: `${FORUM_BASE}watched/threads`,
      watched_forums: `${FORUM_BASE}watched/forums`,
    };
    const base = routes[source];
    const supportsPagination = source !== "latest_activity" && source !== "watched_forums";
    const url = page > 1 && supportsPagination ? `${base.replace(/\/+$/, "")}/page-${page}` : base;

    const { html, loggedIn } = await this.fetchHtmlInternal(url, { signal });
    if ((source === "watched_threads" || source === "watched_forums") && !loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to view your watched threads and forums.", {
        code: "AUTH_REQUIRED",
        url,
      });
    }

    if (source === "watched_forums") {
      return { source, page: 1, total_pages: 1, forums: parseWatchedForums(html) };
    }
    if (source === "latest_activity") {
      return { source, page: 1, total_pages: 1, activity: parseLatestActivity(html) };
    }

    const $ = cheerio.load(html);
    const threads = parseThreadList($);
    const totalPages = parseMaxPage($, page);
    return { source, page, total_pages: totalPages, threads };
  }

  async listTags(signal?: AbortSignal): Promise<TagSummary[]> {
    const { html } = await this.fetchHtmlInternal(`${FORUM_BASE}tags/`, { signal });
    return parseTagsPage(html);
  }

  async getTagResults(
    tagSlug: string,
    page = 1,
    signal?: AbortSignal,
  ): Promise<{ tag: string; page: number; total_pages: number; items: SearchItem[] }> {
    const slug = safeDecodePathSegment(tagSlug.trim().replace(/^\/+|\/+$/g, ""));
    const encodedSlug = encodeURIComponent(slug);
    const url = page > 1 ? `${FORUM_BASE}tags/${encodedSlug}/page-${page}` : `${FORUM_BASE}tags/${encodedSlug}/`;
    const { html } = await this.fetchHtmlInternal(url, { signal });
    const parsed = parseSearchResults(html);
    return {
      tag: slug,
      page,
      total_pages: parsed.total_pages,
      items: parsed.items,
    };
  }

  // ── 3. Thread Reading & Search ────────────────────────────────────────────

  private rememberPostThreadUrl(postId: number | undefined, canonicalUrl: string): void {
    if (!postId || !canonicalUrl.includes("/threads/")) return;
    if (this.postThreadUrlCache.size >= MAX_POST_THREAD_CACHE_ENTRIES && !this.postThreadUrlCache.has(postId)) {
      const oldestKey = this.postThreadUrlCache.keys().next().value;
      if (oldestKey !== undefined) this.postThreadUrlCache.delete(oldestKey);
    }
    this.postThreadUrlCache.set(postId, canonicalUrl);
  }

  async fetchThreadPage(opts: {
    threadRef: string | number;
    page?: number;
    latest?: boolean;
    spoilersMode?: SpoilersMode;
    signal?: AbortSignal;
  }): Promise<ThreadPageBundle> {
    const norm = normalizeThreadRef(opts.threadRef);
    const spoilersMode = opts.spoilersMode ?? this.getDefaultSpoilersMode();
    const isPostOnlyRef = Boolean(norm.postId) && !norm.threadId;

    let baseUrl = norm.url;
    if (isPostOnlyRef && norm.postId) {
      const cachedCanonical = this.postThreadUrlCache.get(norm.postId);
      if (cachedCanonical) {
        baseUrl = cachedCanonical;
      } else if (opts.page !== undefined || opts.latest) {
        // Resolve the post permalink once to discover its canonical thread URL before paginating.
        const initialRes = await this.fetchHtmlInternal(`${FORUM_BASE}posts/${norm.postId}/`, { signal: opts.signal });
        const initialParsed = parseThreadPage(initialRes.html, initialRes.finalUrl, {
          includeQuotes: true,
          includeAuthorStats: true,
          spoilersMode,
          maxPostLength: 0,
        });
        this.rememberPostThreadUrl(norm.postId, initialParsed.info.url);
        if (initialParsed.info.url.includes("/threads/")) {
          baseUrl = initialParsed.info.url;
          const alreadyAtTarget =
            (opts.page !== undefined && initialParsed.info.current_page === Math.max(1, opts.page)) ||
            (Boolean(opts.latest) && initialParsed.info.current_page >= initialParsed.info.total_pages);
          if (alreadyAtTarget) {
            return {
              html: initialRes.html,
              finalUrl: initialRes.finalUrl,
              info: initialParsed.info,
              posts: initialParsed.posts,
              loggedIn: initialRes.loggedIn,
            };
          }
        }
      }
    }

    const usePostRedirect = Boolean(norm.postId) && opts.page === undefined && norm.page === undefined && !opts.latest;
    const targetUrl = usePostRedirect
      ? `${FORUM_BASE}posts/${norm.postId}/`
      : opts.latest
        ? `${baseUrl.replace(/\/+$/, "")}/latest`
        : buildThreadPageUrl(baseUrl, Math.max(1, opts.page ?? norm.page ?? 1));

    const { html, finalUrl, loggedIn } = await this.fetchHtmlInternal(targetUrl, { signal: opts.signal });
    const parsed = parseThreadPage(html, finalUrl, {
      includeQuotes: true,
      includeAuthorStats: true,
      spoilersMode,
      maxPostLength: 0,
    });
    this.rememberPostThreadUrl(norm.postId, parsed.info.url);

    return {
      html,
      finalUrl,
      info: parsed.info,
      posts: parsed.posts,
      loggedIn,
    };
  }

  async searchForum(opts: {
    query: string;
    searchType?: "post" | "profile_post";
    threadsOnly?: boolean;
    titleOnly?: boolean;
    order?: "date" | "relevance" | "replies" | "last_update";
    forumNodeId?: number;
    page?: number;
    signal?: AbortSignal;
  }): Promise<SearchResponseData> {
    await this.syncSession();
    const q = opts.query.trim();
    const page = Math.max(1, opts.page ?? 1);
    const searchType = opts.searchType ?? "post";
    const order = opts.order ?? "date";
    const threadsOnly = Boolean(opts.threadsOnly);
    const titleOnly = Boolean(opts.titleOnly);
    const forumNodeId = opts.forumNodeId;

    if (!q) {
      return { query: "", search_url: "", page: 1, total_pages: 1, items: [] };
    }

    const cacheKey = `${this.sessionEpoch}|${q}|${searchType}|${order}|${threadsOnly ? 1 : 0}|${titleOnly ? 1 : 0}|${forumNodeId ?? ""}`;
    const cachedEntry = this.searchUrlCache.get(cacheKey);
    const hasFreshSearchUrl = Boolean(cachedEntry && cachedEntry.expiresAt > Date.now());

    let html = "";
    let finalSearchUrl = "";

    if (hasFreshSearchUrl && cachedEntry) {
      const target = new URL(cachedEntry.searchUrl);
      if (page > 1) target.searchParams.set("page", String(page));
      else target.searchParams.delete("page");
      const r = await this.fetchHtmlInternal(target.toString(), { signal: opts.signal, syncFirst: false });
      html = r.html;
      finalSearchUrl = cachedEntry.searchUrl;
    } else {
      const fields: Array<[string, string]> = [
        ["keywords", q],
        ["search_type", searchType],
        ["order", order],
      ];
      if (titleOnly) fields.push(["c[title_only]", "1"]);
      if (threadsOnly) fields.push(["c[content]", "thread"]);
      if (forumNodeId && forumNodeId > 0) {
        fields.push(["c[nodes][]", String(forumNodeId)]);
        fields.push(["c[child_nodes]", "1"]);
      }

      // XenForo search is a read-only query submitted via POST; mark idempotent: true.
      const j = await this.xfJsonPost(`${FORUM_BASE}search/search`, fields, {
        requestUri: "/f/search/",
        idempotent: true,
        signal: opts.signal,
      });

      const redirectUrl = typeof j.redirect === "string" ? j.redirect.trim() : "";
      if (!redirectUrl) {
        return { query: q, search_url: "", page: 1, total_pages: 1, items: [] };
      }

      const baseTarget = new URL(absolutizeUrl(redirectUrl));
      const baseSearchUrl = baseTarget.toString();
      if (page > 1) baseTarget.searchParams.set("page", String(page));

      const r = await this.fetchHtmlInternal(baseTarget.toString(), { signal: opts.signal, syncFirst: false });
      html = r.html;
      finalSearchUrl = baseSearchUrl;

      // Evict oldest search URL entry if cache grows beyond cap
      if (this.searchUrlCache.size >= MAX_SEARCH_CACHE_ENTRIES) {
        const oldestKey = this.searchUrlCache.keys().next().value;
        if (oldestKey !== undefined) this.searchUrlCache.delete(oldestKey);
      }
      this.searchUrlCache.set(cacheKey, {
        searchUrl: baseSearchUrl,
        expiresAt: Date.now() + SEARCH_URL_CACHE_TTL_MS,
      });
    }

    const parsed = parseSearchResults(html);
    return {
      query: q,
      search_url: finalSearchUrl,
      ...(parsed.older_url ? { older_url: parsed.older_url } : {}),
      page,
      total_pages: parsed.total_pages,
      items: parsed.items,
    };
  }

  // ── 4. User Profiles & Member Content ─────────────────────────────────────

  async resolveUserId(userRef: string | number, signal?: AbortSignal): Promise<number> {
    if (typeof userRef === "number") return userRef;
    const raw = userRef.trim();
    if (/^\d+$/.test(raw)) return Number(raw);
    if (raw.includes("/members/")) {
      const seg = absolutizeUrl(raw).replace(/\/+$/, "").split("/").pop() || "";
      const m = seg.match(/(\d+)$/);
      if (m) return Number(m[1]);
    }
    const clean = raw.replace(/^@/, "");
    const find = await this.xfJsonGet(`${FORUM_BASE}members/find`, { q: clean }, signal);
    const results = Array.isArray(find.results) ? (find.results as Array<Record<string, unknown>>) : [];
    for (const item of results) {
      const name = String(item.text ?? item.id ?? "").trim();
      if (name.toLowerCase() === clean.toLowerCase()) {
        const uid = String(item.iconHtml ?? "").match(/data-user-id="(\d+)"/)?.[1];
        if (uid) return Number(uid);
      }
    }
    const firstUid = String(results[0]?.iconHtml ?? "").match(/data-user-id="(\d+)"/)?.[1];
    if (firstUid) return Number(firstUid);
    throw new MippedError(`Mipped member "${userRef}" was not found.`, { code: "NOT_FOUND" });
  }

  async getUserProfile(userRef: string | number, signal?: AbortSignal): Promise<UserProfile> {
    const uid = await this.resolveUserId(userRef, signal);
    const url = `${FORUM_BASE}members/${uid}/`;

    const [profRes, aboutRes] = await Promise.allSettled([
      this.fetchHtmlInternal(url, { signal }).catch(async (err) => {
        if (isAbortError(err)) throw err;
        const tt = await this.xfJsonGet(url, { tooltip: "true" }, signal);
        const ttHtmlObj = tt.html as { content?: string } | undefined;
        return { html: typeof ttHtmlObj?.content === "string" ? ttHtmlObj.content : "", finalUrl: url };
      }),
      this.xfJsonGet(`${FORUM_BASE}members/${uid}/about`, undefined, signal),
    ]);

    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    if (profRes.status === "rejected") {
      throw profRes.reason;
    }

    const aboutHtml =
      aboutRes.status === "fulfilled"
        ? typeof (aboutRes.value.html as { content?: string } | undefined)?.content === "string"
          ? ((aboutRes.value.html as { content?: string }).content ?? undefined)
          : undefined
        : undefined;

    return parseUserStatsHtml(profRes.value.html, profRes.value.finalUrl, aboutHtml);
  }

  async getUserContent(
    userId: number,
    type: "posts" | "threads" = "posts",
    page = 1,
    signal?: AbortSignal,
  ): Promise<{ page: number; total_pages: number; items: SearchItem[] }> {
    const params: Record<string, string | number> = { user_id: userId };
    if (type === "threads") params.content = "thread";
    const { html, finalUrl } = await this.fetchHtmlInternal(`${FORUM_BASE}search/member`, { params, signal });
    let targetHtml = html;
    if (page > 1) {
      const u = new URL(finalUrl);
      u.searchParams.set("page", String(page));
      const r = await this.fetchHtmlInternal(u.toString(), { signal, syncFirst: false });
      targetHtml = r.html;
    }
    const parsed = parseSearchResults(targetHtml);
    return {
      page,
      total_pages: parsed.total_pages,
      items: parsed.items,
    };
  }

  // ── 5. Direct Messages, Alerts, Bookmarks ─────────────────────────────────

  async listDirectMessages(
    page = 1,
    signal?: AbortSignal,
  ): Promise<{ page: number; total_pages: number; conversations: DirectMessageSummary[] }> {
    const url = page > 1 ? `${FORUM_BASE}direct-messages/page-${page}` : `${FORUM_BASE}direct-messages/`;
    const { html, loggedIn } = await this.fetchHtmlInternal(url, { signal });
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to view Direct Messages.", {
        code: "AUTH_REQUIRED",
        url,
      });
    }
    const parsed = parseDirectMessagesList(html);
    return { page, ...parsed };
  }

  async readDirectMessage(
    ref: string | number,
    opts?: { page?: number; latest?: boolean; signal?: AbortSignal },
  ): Promise<DirectMessageThread> {
    const { url } = extractConversationId(ref);
    const target = opts?.latest
      ? `${url.replace(/\/+$/, "")}/latest`
      : opts?.page && opts.page > 1
        ? `${url.replace(/\/+$/, "")}/page-${opts.page}`
        : url;
    const { html, finalUrl, loggedIn } = await this.fetchHtmlInternal(target, { signal: opts?.signal });
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to read Direct Messages.", {
        code: "AUTH_REQUIRED",
        url: target,
      });
    }
    return parseDirectMessageThread(html, finalUrl);
  }

  async replyDirectMessage(ref: string | number, message: string): Promise<{ redirect?: string }> {
    const { url } = extractConversationId(ref);
    const { html, finalUrl, loggedIn } = await this.fetchHtmlInternal(`${url.replace(/\/+$/, "")}/latest`);
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to reply to Direct Messages.", { code: "AUTH_REQUIRED" });
    }
    const $ = cheerio.load(html);
    const action =
      $("form[action*='/add-reply']").first().attr("action") || `${finalUrl.replace(/\/page-\d+.*$/, "")}/add-reply`;
    const lastDate = $('input[name="last_date"]').first().attr("value") || "";
    const lastKnown = $('input[name="last_known_date"]').first().attr("value") || lastDate;
    const fields: Array<[string, string]> = [["message", message]];
    if (lastDate) fields.push(["last_date", lastDate]);
    if (lastKnown) fields.push(["last_known_date", lastKnown]);
    const res = await this.xfJsonPost(action, fields, {
      requestUri: new URL(finalUrl).pathname,
      idempotent: false,
    });
    return { ...(typeof res.redirect === "string" ? { redirect: res.redirect } : {}) };
  }

  async startDirectMessage(recipients: string[], title: string, message: string): Promise<{ redirect?: string }> {
    const cleanRecipients = recipients
      .map((r) => r.trim().replace(/^@/, ""))
      .filter(Boolean)
      .join(", ");
    if (!cleanRecipients) {
      throw new MippedError("Enter at least one recipient username.", { code: "INVALID_INPUT" });
    }
    const res = await this.xfJsonPost(
      `${FORUM_BASE}direct-messages/add`,
      [
        ["recipients", cleanRecipients],
        ["title", title],
        ["message", message],
      ],
      {
        requestUri: "/f/direct-messages/add",
        idempotent: false,
      },
    );
    return { ...(typeof res.redirect === "string" ? { redirect: res.redirect } : {}) };
  }

  async leaveDirectMessage(ref: string | number, ignoreFuture = false): Promise<void> {
    const { url } = extractConversationId(ref);
    await this.xfJsonPost(
      `${url.replace(/\/+$/, "")}/leave`,
      [["recipient_state", ignoreFuture ? "deleted_ignored" : "deleted"]],
      {
        requestUri: new URL(url).pathname,
        idempotent: false,
      },
    );
  }

  async getAlerts(page = 1, signal?: AbortSignal): Promise<{ page: number; total_pages: number; alerts: AlertItem[] }> {
    const url = page > 1 ? `${FORUM_BASE}account/alerts?page=${page}` : `${FORUM_BASE}account/alerts`;
    const { html, loggedIn } = await this.fetchHtmlInternal(url, { signal });
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to view Alerts.", {
        code: "AUTH_REQUIRED",
        url,
      });
    }
    const parsed = parseAlertsPage(html);
    return { page, ...parsed };
  }

  async markAlertsRead(): Promise<void> {
    await this.xfJsonPost(`${FORUM_BASE}account/alerts/mark-read`, [], {
      requestUri: "/f/account/alerts",
      idempotent: false,
    });
  }

  async listBookmarks(
    page = 1,
    signal?: AbortSignal,
  ): Promise<{ page: number; total_pages: number; bookmarks: BookmarkItem[] }> {
    const params: Record<string, number | undefined> | undefined = page > 1 ? { page } : undefined;
    const { html, loggedIn } = await this.fetchHtmlInternal(`${FORUM_BASE}account/bookmarks`, { params, signal });
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to view Bookmarks.", {
        code: "AUTH_REQUIRED",
        url: `${FORUM_BASE}account/bookmarks`,
      });
    }
    const parsed = parseBookmarksPage(html);
    return { page, ...parsed };
  }

  async toggleBookmark(
    postRef: string | number,
    action: "add" | "remove",
    note?: string,
    labels?: string[],
  ): Promise<{ post_id: number; message?: string }> {
    const pid = extractPostId(postRef);
    const fields: Array<[string, string]> = [];
    if (action === "remove") {
      fields.push(["delete", "1"]);
    } else {
      if (note !== undefined && note.trim()) fields.push(["message", note.trim()]);
      if (labels?.length) fields.push(["labels", labels.join(", ")]);
    }
    const res = await this.xfJsonPost(`${FORUM_BASE}posts/${pid}/bookmark`, fields, {
      requestUri: `/f/posts/${pid}/`,
      idempotent: false,
    });
    return {
      post_id: pid,
      ...(typeof res.message === "string" ? { message: res.message } : {}),
    };
  }

  async watchTarget(kind: "thread" | "forum", ref: string | number, stop = false): Promise<{ watching: boolean }> {
    const targetUrl = kind === "thread" ? normalizeThreadRef(ref).url : (await this.resolveForumRef(ref)).url;
    const fields: Array<[string, string]> = stop
      ? [["stop", "1"]]
      : [
          ["email_subscribe", "0"],
          ...(kind === "forum"
            ? ([
                ["notify", "thread"],
                ["send_alert", "1"],
              ] as Array<[string, string]>)
            : []),
        ];
    await this.xfJsonPost(`${targetUrl.replace(/\/+$/, "")}/watch`, fields, {
      requestUri: new URL(targetUrl).pathname,
      idempotent: false,
    });
    return { watching: !stop };
  }

  // ── 6. Interactive Forum Actions (Non-Idempotent Writes) ──────────────────

  async replyToThread(
    threadRef: string | number,
    message: string,
    quotePost?: { postId: number; author: string; authorId?: number; text: string },
  ): Promise<{ redirect?: string }> {
    const { url } = normalizeThreadRef(threadRef);
    const { html, finalUrl, loggedIn } = await this.fetchHtmlInternal(`${url.replace(/\/+$/, "")}/latest`);
    if (!loggedIn) {
      throw new MippedError("Sign in with mipped.com cookies to post replies.", { code: "AUTH_REQUIRED" });
    }
    const $ = cheerio.load(html);
    const action = $("form[action*='/add-reply']").first().attr("action") || `${url.replace(/\/+$/, "")}/add-reply`;
    const lastDate = $('input[name="last_date"]').first().attr("value") || "";
    const lastKnown = $('input[name="last_known_date"]').first().attr("value") || lastDate;

    let fullMessage = message;
    if (quotePost) {
      const header = quotePost.authorId
        ? `[QUOTE="${quotePost.author}, post: ${quotePost.postId}, member: ${quotePost.authorId}"]`
        : `[QUOTE="${quotePost.author}, post: ${quotePost.postId}"]`;
      fullMessage = `${header}\n${quotePost.text.slice(0, 800)}\n[/QUOTE]\n${message}`;
    }

    const fields: Array<[string, string]> = [["message", fullMessage]];
    if (lastDate) fields.push(["last_date", lastDate]);
    if (lastKnown) fields.push(["last_known_date", lastKnown]);

    const res = await this.xfJsonPost(action, fields, {
      requestUri: new URL(finalUrl).pathname,
      idempotent: false,
    });
    return { ...(typeof res.redirect === "string" ? { redirect: res.redirect } : {}) };
  }

  async createThread(opts: {
    forum: string | number;
    title: string;
    message: string;
    prefixId?: number;
    tags?: string[];
  }): Promise<{ redirect?: string }> {
    const resolved = await this.resolveForumRef(opts.forum);
    const fields: Array<[string, string]> = [
      ["title", opts.title],
      ["message", opts.message],
    ];
    if (opts.prefixId && opts.prefixId > 0) fields.push(["prefix_id", String(opts.prefixId)]);
    if (opts.tags?.length) fields.push(["tags", opts.tags.join(", ")]);

    const res = await this.xfJsonPost(`${resolved.url.replace(/\/+$/, "")}/post-thread`, fields, {
      requestUri: new URL(resolved.url).pathname,
      idempotent: false,
    });
    return { ...(typeof res.redirect === "string" ? { redirect: res.redirect } : {}) };
  }

  async reactPost(
    postRef: string | number,
    reactionId = 1,
  ): Promise<{ reaction_state: number | null; link_text?: string }> {
    const pid = extractPostId(postRef);
    const res = await this.xfJsonPost(`${FORUM_BASE}posts/${pid}/react?reaction_id=${reactionId}`, [], {
      requestUri: `/f/posts/${pid}/`,
      idempotent: false,
    });
    return {
      reaction_state: typeof res.reactionId === "number" ? res.reactionId : null,
      ...(typeof res.linkText === "string" ? { link_text: res.linkText } : {}),
    };
  }

  async votePoll(threadRef: string | number, optionIds: number[]): Promise<void> {
    if (optionIds.length === 0) {
      throw new MippedError("Select at least one poll option.", { code: "INVALID_INPUT" });
    }
    const { url } = normalizeThreadRef(threadRef);
    const fields: Array<[string, string]> = optionIds.map((id) => ["responses[]", String(id)]);
    await this.xfJsonPost(`${url.replace(/\/+$/, "")}/poll/vote`, fields, {
      requestUri: new URL(url).pathname,
      idempotent: false,
    });
  }

  async getPostById(postId: number, signal?: AbortSignal): Promise<ForumPost | null> {
    const { html, finalUrl } = await this.fetchHtmlInternal(`${FORUM_BASE}posts/${postId}/`, { signal });
    const $ = cheerio.load(html);
    const tid = finalUrl.includes("/threads/") ? (normalizeThreadRef(finalUrl).threadId ?? undefined) : undefined;
    const pgMatch = finalUrl.match(/\/page-(\d+)/);
    const page = pgMatch ? Number(pgMatch[1]) : 1;
    let found: ForumPost | null = null;
    $("article.message--post").each((_, art) => {
      const parsed = parsePostArticle($, art, {
        threadId: tid,
        page,
        includeQuotes: true,
        includeAuthorStats: true,
        spoilersMode: this.getDefaultSpoilersMode(),
      });
      if (parsed && parsed.post_id === postId) {
        found = parsed;
        return false;
      }
    });
    return found;
  }
}

export const mippedClient = new MippedClient();

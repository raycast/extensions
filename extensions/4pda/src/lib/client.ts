import { getPreferenceValues } from "@raycast/api";
import { getCachedForumIndex, getCachedForumTree, setCachedForumIndex, setCachedForumTree } from "./cache";
import { resolveActiveSession } from "./cookies";
import type { QueryParamsInput } from "./encoding";
import { FourPdaError, createAbortError, raceWithAbort } from "./errors";
import { FourPdaHttp, type MultipartField } from "./http";
import { truncateText } from "./markdown";
import { parseNewsArticle, parseNewsFeed, parseNewsSearch } from "./news-parser";
import {
  parseActionError,
  parseAuthState,
  parseDevDbDevice,
  parseDevDbSearch,
  parseFavorites,
  parseForumIndex,
  parseForumTreeFromSearch,
  parseInspectorFav,
  parseInspectorQms,
  parseMentions,
  parsePollForm,
  parseSearchPosts,
  parseSearchTopics,
  parseSubforumPage,
  parseTopicPage,
  parseUserProfile,
} from "./parser";
import { parseQmsContacts, parseQmsDialogs, parseQmsMessages, parseQmsXhrEnvelope } from "./qms-parser";
import type {
  ActionFeedback,
  DevDbDevice,
  DevDbSearchItem,
  ExtensionPreferences,
  FavoriteTrackType,
  FavoritesPageResult,
  ForumCategoryNode,
  ForumPost,
  ForumTreeItem,
  InspectorFavItem,
  InspectorQmsItem,
  MentionsPageResult,
  NewsArticleResult,
  NewsFeedResult,
  NewsSearchResult,
  QmsContact,
  QmsDialog,
  QmsThreadResult,
  ResolvedSessionInfo,
  SearchPostResult,
  SearchTopicResult,
  SessionStatusResult,
  SpoilerMode,
  SubforumPageResult,
  TopicPageResult,
  UserProfile,
} from "./types";
import {
  FORUM_BASE,
  SITE_ORIGIN,
  buildForumPageUrl,
  buildNewsFeedUrl,
  buildTopicPageUrl,
  extractForumId,
  extractPostId,
  extractTopicId,
  extractUserId,
  normalizeArticleUrl,
  normalizeDevDbRef,
  parseTopicRef,
} from "./urls";

const FORUM_MEMORY_TTL_MS = 10 * 60 * 1000;
const PROFILE_META_TTL_MS = 20 * 60 * 1000;
const DEFAULT_MAX_POST_LENGTH = 6_000;

export class FourPdaService {
  private readonly http = new FourPdaHttp();
  private forumIndexMemory: { categories: ForumCategoryNode[]; fetchedAt: number } | null = null;
  private forumTreeMemory: { items: ForumTreeItem[]; fetchedAt: number; isFallback: boolean } | null = null;
  private profileMetaCache = new Map<number, { username?: string; group?: string; fetchedAt: number }>();

  // Shared in-flight promises (NEVER receive caller AbortSignal directly; callers use raceWithAbort).
  private inFlightForumIndex: Promise<ForumCategoryNode[]> | null = null;
  private inFlightForumTree: Promise<{ items: ForumTreeItem[]; isFallback: boolean }> | null = null;
  private inFlightAuthKey: Promise<string> | null = null;

  private getPrefs(): ExtensionPreferences {
    return getPreferenceValues<ExtensionPreferences>();
  }

  private async prepareSession(signal?: AbortSignal): Promise<ResolvedSessionInfo> {
    if (signal?.aborted) {
      throw createAbortError(signal);
    }
    const prefs = this.getPrefs();
    const resolved = await resolveActiveSession(prefs);
    if (signal?.aborted) {
      throw createAbortError(signal);
    }
    const changed = this.http.syncSession(resolved, prefs);
    if (changed) {
      this.forumTreeMemory = null;
      this.profileMetaCache.clear();
      this.inFlightAuthKey = null;
    }
    return resolved;
  }

  private requireAuth(feature: string): void {
    if (!this.http.hasAuthCookies()) {
      throw new FourPdaError(
        `${feature} requires 4PDA session cookies (member_id and pass_hash). Sign in to 4pda.to in any browser, then configure cookies in My 4PDA -> Configure Session Cookies or Extension Preferences.`,
        { code: "AUTH_REQUIRED" },
      );
    }
  }

  private async ensureAuthKey(hintUrl?: string, signal?: AbortSignal): Promise<string> {
    const cached = this.http.getAuthKey();
    if (cached) return cached;

    if (!this.inFlightAuthKey) {
      const target = hintUrl ?? `${FORUM_BASE}?showforum=200`;
      const work = (async () => {
        const res = await this.http.getHtml(target);
        const auth = parseAuthState(res.text);
        this.http.setAuthMeta({ authKey: auth.auth_key, memberId: auth.member_id });
        const key = auth.auth_key || this.http.getAuthKey();
        if (!key) {
          throw new FourPdaError(
            "Could not obtain a 4PDA CSRF auth_key. Verify that your session cookies are still active in My 4PDA.",
            { code: "CSRF_MISSING", url: res.finalUrl },
          );
        }
        return key;
      })();
      this.inFlightAuthKey = work;
      work
        .catch(() => {})
        .finally(() => {
          if (this.inFlightAuthKey === work) {
            this.inFlightAuthKey = null;
          }
        });
    }

    return raceWithAbort(this.inFlightAuthKey, signal);
  }

  async getSessionMeta(signal?: AbortSignal): Promise<ResolvedSessionInfo> {
    return this.prepareSession(signal);
  }

  /**
   * Returns current cookie configuration and optionally verifies live login status,
   * username/group, and unread favorites / QMS dialog counts against 4pda.to.
   */
  async getSessionStatus(verify = true, signal?: AbortSignal): Promise<SessionStatusResult> {
    const resolved = await this.prepareSession(signal);

    if (!verify || !resolved.hasAuthCookies) {
      return {
        verified: false,
        logged_in: false,
        ...(resolved.memberId ? { member_id: resolved.memberId } : {}),
        has_auth_key: Boolean(this.http.getAuthKey()),
        cookie_source: resolved.source,
        cookie_source_label: resolved.sourceLabel,
        cookie_names: resolved.cookieNames,
        has_auth_cookies: resolved.hasAuthCookies,
        has_cf_clearance: resolved.hasCfClearance,
        ...(resolved.warning ? { cookie_warning: resolved.warning } : {}),
      };
    }

    const res = await this.http.getHtml(`${FORUM_BASE}?showforum=200`, { signal });
    const auth = parseAuthState(res.text);
    this.http.setAuthMeta({ authKey: auth.auth_key, memberId: auth.member_id });

    let username: string | undefined;
    let group: string | undefined;
    let unreadFavorites: InspectorFavItem[] | undefined;
    let unreadQms: InspectorQmsItem[] | undefined;

    if (auth.logged_in && auth.member_id) {
      const cached = this.profileMetaCache.get(auth.member_id);
      const needProfile = !cached || Date.now() - cached.fetchedAt > PROFILE_META_TTL_MS;

      const tasks: Array<Promise<void>> = [];

      if (needProfile) {
        tasks.push(
          this.http.getHtml(`${FORUM_BASE}?showuser=${auth.member_id}`, { signal }).then((profRes) => {
            const prof = parseUserProfile(profRes.text, auth.member_id);
            username = prof.username || undefined;
            group = prof.group;
            this.profileMetaCache.set(auth.member_id!, {
              username,
              group,
              fetchedAt: Date.now(),
            });
          }),
        );
      } else {
        username = cached.username;
        group = cached.group;
      }

      tasks.push(
        this.http.getHtml(`${FORUM_BASE}?act=inspector&CODE=fav`, { signal }).then((favRes) => {
          unreadFavorites = parseInspectorFav(favRes.text);
        }),
      );

      tasks.push(
        this.http.getHtml(`${FORUM_BASE}?act=inspector&CODE=qms`, { signal }).then((qmsRes) => {
          unreadQms = parseInspectorQms(qmsRes.text);
        }),
      );

      await Promise.allSettled(tasks);
      if (signal?.aborted) {
        throw createAbortError(signal);
      }
    }

    return {
      verified: true,
      logged_in: auth.logged_in,
      ...(auth.member_id ? { member_id: auth.member_id } : {}),
      ...(username ? { username } : {}),
      ...(group ? { group } : {}),
      has_auth_key: Boolean(auth.auth_key || this.http.getAuthKey()),
      ...(auth.qms_unread !== undefined ? { qms_unread: auth.qms_unread } : {}),
      ...(auth.events?.length ? { events: auth.events } : {}),
      ...(unreadFavorites !== undefined
        ? {
            unread_favorites_count: unreadFavorites.length,
            unread_favorites: unreadFavorites.slice(0, 20),
          }
        : {}),
      ...(unreadQms !== undefined
        ? {
            unread_qms_dialogs_count: unreadQms.length,
            unread_qms_dialogs: unreadQms.slice(0, 20),
          }
        : {}),
      cookie_source: resolved.source,
      cookie_source_label: resolved.sourceLabel,
      cookie_names: resolved.cookieNames,
      has_auth_cookies: resolved.hasAuthCookies,
      has_cf_clearance: resolved.hasCfClearance,
      ...(resolved.warning ? { cookie_warning: resolved.warning } : {}),
    };
  }

  /** Fetches the public 4PDA forum index categories with safe public caching & StrictMode dedupe. */
  async getForumIndex(
    refresh = false,
    signal?: AbortSignal,
  ): Promise<{
    categories: ForumCategoryNode[];
    fromCache: boolean;
    updatedAt: number;
  }> {
    await this.prepareSession(signal);

    const now = Date.now();
    if (!refresh && this.forumIndexMemory && now - this.forumIndexMemory.fetchedAt < FORUM_MEMORY_TTL_MS) {
      return {
        categories: this.forumIndexMemory.categories,
        fromCache: false,
        updatedAt: this.forumIndexMemory.fetchedAt,
      };
    }

    if (!refresh) {
      const cached = getCachedForumIndex();
      if (cached && cached.data.length > 0) {
        this.forumIndexMemory = { categories: cached.data, fetchedAt: cached.updatedAt };
        return {
          categories: cached.data,
          fromCache: true,
          updatedAt: cached.updatedAt,
        };
      }
    }

    if (!this.inFlightForumIndex) {
      const work = (async () => {
        const res = await this.http.getHtml(`${FORUM_BASE}?act=idx`);
        const categories = parseForumIndex(res.text);
        if (categories.length > 0) {
          this.forumIndexMemory = { categories, fetchedAt: Date.now() };
          setCachedForumIndex(categories);
        }
        return categories;
      })();
      this.inFlightForumIndex = work;
      work
        .catch(() => {})
        .finally(() => {
          if (this.inFlightForumIndex === work) {
            this.inFlightForumIndex = null;
          }
        });
    }

    const categories = await raceWithAbort(this.inFlightForumIndex, signal);
    return {
      categories,
      fromCache: false,
      updatedAt: this.forumIndexMemory?.fetchedAt ?? Date.now(),
    };
  }

  /** Fetches the full 4PDA forum tree (via act=search when available, gracefully falling back to act=idx). */
  async getForumTree(
    refresh = false,
    signal?: AbortSignal,
  ): Promise<{
    items: ForumTreeItem[];
    isFallback: boolean;
    fromCache: boolean;
  }> {
    await this.prepareSession(signal);

    const now = Date.now();
    if (!refresh && this.forumTreeMemory && now - this.forumTreeMemory.fetchedAt < FORUM_MEMORY_TTL_MS) {
      return {
        items: this.forumTreeMemory.items,
        isFallback: this.forumTreeMemory.isFallback,
        fromCache: false,
      };
    }

    if (!refresh) {
      const cached = getCachedForumTree();
      if (cached && cached.data.length > 0) {
        this.forumTreeMemory = {
          items: cached.data,
          fetchedAt: cached.updatedAt,
          isFallback: cached.data.length < 250,
        };
        return {
          items: cached.data,
          isFallback: cached.data.length < 250,
          fromCache: true,
        };
      }
    }

    if (!this.inFlightForumTree) {
      const work = (async () => {
        try {
          const res = await this.http.getHtml(`${FORUM_BASE}?act=search`);
          const items = parseForumTreeFromSearch(res.text);
          if (items.length > 0) {
            this.forumTreeMemory = { items, fetchedAt: Date.now(), isFallback: false };
            setCachedForumTree(items);
            return { items, isFallback: false };
          }
        } catch (err) {
          if (!(err instanceof FourPdaError && err.code === "CLOUDFLARE_CHALLENGE")) {
            throw err;
          }
        }

        const idxRes = await this.http.getHtml(`${FORUM_BASE}?act=idx`);
        const categories = parseForumIndex(idxRes.text);
        if (categories.length > 0) {
          this.forumIndexMemory = { categories, fetchedAt: Date.now() };
          setCachedForumIndex(categories);
        }

        const flat: ForumTreeItem[] = [];
        for (const cat of categories) {
          flat.push({ id: cat.id, name: cat.title, depth: 0, url: cat.url });
          for (const f of cat.forums) {
            flat.push({ id: f.id, name: f.name, depth: 1, parent_id: cat.id, url: f.url });
            for (const sf of f.subforums ?? []) {
              flat.push({ id: sf.id, name: sf.name, depth: 2, parent_id: f.id, url: sf.url });
            }
          }
        }
        this.forumTreeMemory = { items: flat, fetchedAt: Date.now(), isFallback: true };
        if (flat.length > 0) {
          setCachedForumTree(flat);
        }
        return { items: flat, isFallback: true };
      })();
      this.inFlightForumTree = work;
      work
        .catch(() => {})
        .finally(() => {
          if (this.inFlightForumTree === work) {
            this.inFlightForumTree = null;
          }
        });
    }

    const result = await raceWithAbort(this.inFlightForumTree, signal);
    return { ...result, fromCache: false };
  }

  async getSubforumPage(opts: {
    forumId: number;
    page?: number;
    sortKey?: string;
    sortBy?: string;
    signal?: AbortSignal;
  }): Promise<SubforumPageResult> {
    await this.prepareSession(opts.signal);
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const url = buildForumPageUrl(opts.forumId, page, {
      sort_key: opts.sortKey,
      sort_by: opts.sortBy,
    });
    const res = await this.http.getHtml(url, { signal: opts.signal });
    return parseSubforumPage(res.text, {
      fallback_forum_id: opts.forumId,
      page,
      st: (page - 1) * 30,
    });
  }

  async getTopicPage(opts: {
    topicId: number;
    page?: number;
    postId?: number;
    spoilers?: SpoilerMode;
    signal?: AbortSignal;
  }): Promise<TopicPageResult> {
    await this.prepareSession(opts.signal);
    const spoilers = opts.spoilers ?? ((this.getPrefs().defaultSpoilersMode as SpoilerMode) || "summary");

    let url: string;
    let fallbackPage = Math.max(1, Math.floor(opts.page ?? 1));
    if (opts.postId && opts.page === undefined) {
      url = `${FORUM_BASE}?showtopic=${opts.topicId}&view=findpost&p=${opts.postId}`;
      fallbackPage = 1;
    } else {
      url = buildTopicPageUrl(opts.topicId, fallbackPage);
    }

    const res = await this.http.getHtml(url, { signal: opts.signal });
    const parsedUrl = new URL(res.finalUrl);
    const stParam = parsedUrl.searchParams.get("st");
    const st = stParam && /^\d+$/.test(stParam) ? Number(stParam) : (fallbackPage - 1) * 20;
    const effectivePage = Math.floor(st / 20) + 1;

    const parsed = parseTopicPage(res.text, {
      fallback_topic_id: opts.topicId,
      page: effectivePage,
      st,
      include_quotes: true,
      include_author_info: true,
      spoilers,
      max_post_length: DEFAULT_MAX_POST_LENGTH,
    });

    if (parsed.poll && parsed.poll.can_vote && !parsed.poll.has_results) {
      try {
        const showRes = await this.http.getHtml(buildTopicPageUrl(opts.topicId, 1, { mode: "show" }), {
          signal: opts.signal,
        });
        const resultsPoll = parsePollForm(showRes.text);
        if (resultsPoll && resultsPoll.has_results) {
          parsed.poll = resultsPoll;
        }
      } catch {
        // Keep base poll if mode=show fails.
      }
    }

    return parsed;
  }

  /**
   * Searches 4PDA forum topics or posts. Attempts the request even in guest mode;
   * if 4PDA enforces login or a Cloudflare challenge on guest search, surfaces a clear error.
   */
  async searchForum(opts: {
    query: string;
    result: "topics" | "posts";
    sort: "rel" | "dd" | "da";
    source?: "all" | "top" | "pst";
    forumId?: number;
    page?: number;
    signal?: AbortSignal;
  }): Promise<{ topicsResult?: SearchTopicResult; postsResult?: SearchPostResult }> {
    await this.prepareSession(opts.signal);
    const q = opts.query.trim();
    if (!q) {
      return opts.result === "topics"
        ? { topicsResult: { query: "", page: 1, total_pages: 1, has_next: false, topics: [] } }
        : { postsResult: { query: "", page: 1, total_pages: 1, has_next: false, posts: [] } };
    }

    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const pageSize = opts.result === "topics" ? 50 : 20;
    const st = (page - 1) * pageSize;

    const queryParams: QueryParamsInput = {
      act: "search",
      noform: 1,
      result: opts.result,
      source: opts.source ?? "all",
      sort: opts.sort,
      query: q,
      ...(opts.forumId ? { "forums[]": [opts.forumId], subforums: 1 } : {}),
      ...(st > 0 ? { st } : {}),
    };

    const res = await this.http.getHtml(FORUM_BASE, {
      query: queryParams,
      queryEncoding: "cp1251",
      paceSearch: true,
      signal: opts.signal,
    });

    if (opts.result === "topics") {
      const parsed = parseSearchTopics(res.text, { query: q, page, st });
      if (parsed.topics.length === 0) {
        const fb = parseActionError(res.text);
        if (!fb.ok && fb.error) {
          throw new FourPdaError(
            this.http.hasAuthCookies()
              ? fb.error
              : `4PDA forum search requires signing in (${fb.error}). Open My 4PDA -> Configure Session Cookies or try Site & News Search without signing in.`,
            { code: this.http.hasAuthCookies() ? "HTTP_ERROR" : "AUTH_REQUIRED", url: res.finalUrl },
          );
        }
      }
      return { topicsResult: parsed };
    }

    const spoilers = (this.getPrefs().defaultSpoilersMode as SpoilerMode) || "summary";
    const parsed = parseSearchPosts(res.text, {
      query: q,
      page,
      st,
      max_post_length: 2_500,
      include_quotes: true,
      include_author_info: false,
      spoilers,
    });
    if (parsed.posts.length === 0) {
      const fb = parseActionError(res.text);
      if (!fb.ok && fb.error) {
        throw new FourPdaError(
          this.http.hasAuthCookies()
            ? fb.error
            : `4PDA forum search requires signing in (${fb.error}). Open My 4PDA -> Configure Session Cookies or try Site & News Search without signing in.`,
          { code: this.http.hasAuthCookies() ? "HTTP_ERROR" : "AUTH_REQUIRED", url: res.finalUrl },
        );
      }
    }
    return { postsResult: parsed };
  }

  /** Public 4PDA news feed (works without login). */
  async getNewsFeed(opts: { category?: string; page?: number; signal?: AbortSignal }): Promise<NewsFeedResult> {
    await this.prepareSession(opts.signal);
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const url = buildNewsFeedUrl(opts.category, page);
    const res = await this.http.getHtml(url, { signal: opts.signal });
    return parseNewsFeed(res.text, res.finalUrl);
  }

  /** Public 4PDA site & news search (works without login). */
  async searchNews(opts: { query: string; page?: number; signal?: AbortSignal }): Promise<NewsSearchResult> {
    await this.prepareSession(opts.signal);
    const q = opts.query.trim();
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    if (!q) {
      return { query: "", page, has_next: false, items: [] };
    }
    const url = page > 1 ? `${SITE_ORIGIN}/page/${page}/` : `${SITE_ORIGIN}/`;
    const res = await this.http.getHtml(url, {
      query: { s: q },
      queryEncoding: "cp1251",
      paceSearch: true,
      signal: opts.signal,
    });
    return parseNewsSearch(res.text, q, res.finalUrl);
  }

  /** Public 4PDA news article reader (works without login). */
  async getNewsArticle(opts: {
    article: string | number;
    includeComments?: boolean;
    maxComments?: number;
    signal?: AbortSignal;
  }): Promise<NewsArticleResult> {
    await this.prepareSession(opts.signal);
    const { url } = normalizeArticleUrl(opts.article);
    const res = await this.http.getHtml(url, { signal: opts.signal });
    return parseNewsArticle(res.text, res.finalUrl, {
      include_comments: opts.includeComments ?? true,
      max_comments: opts.maxComments ?? 25,
      max_text_length: 25_000,
    });
  }

  /** Public 4PDA DevDB device search (works without login). */
  async searchDevDb(query: string, signal?: AbortSignal): Promise<DevDbSearchItem[]> {
    await this.prepareSession(signal);
    const q = query.trim();
    if (!q) return [];
    const res = await this.http.getHtml(`${SITE_ORIGIN}/devdb/search`, {
      query: { s: q },
      queryEncoding: "cp1251",
      paceSearch: true,
      signal,
    });
    return parseDevDbSearch(res.text);
  }

  /** Public 4PDA DevDB full specifications reader (works without login). */
  async getDevDbDevice(slugOrUrl: string, signal?: AbortSignal): Promise<DevDbDevice> {
    await this.prepareSession(signal);
    const { slug, url } = normalizeDevDbRef(slugOrUrl);
    const res = await this.http.getHtml(url, { signal });
    return parseDevDbDevice(res.text, slug);
  }

  /** Public 4PDA user profile reader (works without login). */
  async getUserProfile(user: string | number, signal?: AbortSignal): Promise<UserProfile> {
    await this.prepareSession(signal);
    const userId = extractUserId(user);
    const res = await this.http.getHtml(`${FORUM_BASE}?showuser=${userId}`, { signal });
    return parseUserProfile(res.text, userId);
  }

  // =========================================================================
  // Authenticated Hub: Favorites, Mentions, QMS, Replies & Reputation
  // =========================================================================

  async getFavorites(opts: {
    page?: number;
    unreadOnly?: boolean;
    signal?: AbortSignal;
  }): Promise<{ pageResult?: FavoritesPageResult; unreadItems?: InspectorFavItem[] }> {
    await this.prepareSession(opts.signal);
    this.requireAuth("Favorites");

    if (opts.unreadOnly) {
      const res = await this.http.getHtml(`${FORUM_BASE}?act=inspector&CODE=fav`, { signal: opts.signal });
      return { unreadItems: parseInspectorFav(res.text) };
    }

    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const st = (page - 1) * 30;
    const res = await this.http.getHtml(FORUM_BASE, {
      query: {
        act: "fav",
        type: "all",
        ...(st > 0 ? { st } : {}),
      },
      signal: opts.signal,
    });
    return { pageResult: parseFavorites(res.text, { page, st }) };
  }

  async addFavorite(opts: {
    topicId?: number;
    forumId?: number;
    trackType?: FavoriteTrackType;
  }): Promise<ActionFeedback> {
    await this.prepareSession();
    this.requireAuth("Add to Favorites");
    const track = opts.trackType ?? "delayed";
    const res = await this.http.request(FORUM_BASE, {
      method: "GET",
      retries: 1,
      idempotent: false,
      query: {
        act: "fav",
        type: "add",
        ...(opts.topicId !== undefined ? { t: opts.topicId } : { f: opts.forumId }),
        track_type: track,
      },
    });
    return parseActionError(res.text);
  }

  async removeFavorite(favId: number): Promise<ActionFeedback> {
    await this.prepareSession();
    this.requireAuth("Remove from Favorites");
    const res = await this.http.request(FORUM_BASE, {
      method: "GET",
      retries: 1,
      idempotent: false,
      query: {
        act: "fav",
        sort_key: "",
        sort_by: "",
        prune_day: 0,
        type: "all",
        st: 0,
        selectedtids: favId,
        tact: "delete",
      },
    });
    return parseActionError(res.text);
  }

  async getMentions(opts: { page?: number; unreadOnly?: boolean; signal?: AbortSignal }): Promise<MentionsPageResult> {
    await this.prepareSession(opts.signal);
    this.requireAuth("Mentions");
    const page = Math.max(1, Math.floor(opts.page ?? 1));
    const st = (page - 1) * 20;
    const res = await this.http.getHtml(FORUM_BASE, {
      query: {
        act: "mentions",
        ...(st > 0 ? { st } : {}),
      },
      signal: opts.signal,
    });
    const parsed = parseMentions(res.text, {
      page,
      st,
      max_post_length: 2_500,
      include_author_info: false,
    });
    return opts.unreadOnly ? { ...parsed, items: parsed.items.filter((i) => !i.is_read) } : parsed;
  }

  async getQmsContacts(signal?: AbortSignal): Promise<{ contacts: QmsContact[]; unreadDialogs: InspectorQmsItem[] }> {
    await this.prepareSession(signal);
    this.requireAuth("QMS Private Messages");

    const [contactsRes, unreadRes] = await Promise.allSettled([
      this.http.getHtml(`${FORUM_BASE}?act=qms-xhr&action=userlist`, { signal }),
      this.http.getHtml(`${FORUM_BASE}?act=inspector&CODE=qms`, { signal }),
    ]);
    if (signal?.aborted) {
      throw createAbortError(signal);
    }

    let contacts: QmsContact[] = [];
    if (contactsRes.status === "fulfilled") {
      contacts = parseQmsContacts(contactsRes.value.text);
    }
    if (contacts.length === 0) {
      const fullRes = await this.http.getHtml(`${FORUM_BASE}?act=qms`, { signal });
      contacts = parseQmsContacts(fullRes.text);
    }

    const unreadDialogs = unreadRes.status === "fulfilled" ? parseInspectorQms(unreadRes.value.text) : [];
    return { contacts, unreadDialogs };
  }

  async getQmsDialogs(memberId: number, signal?: AbortSignal): Promise<QmsDialog[]> {
    await this.prepareSession(signal);
    this.requireAuth("QMS Threads");
    const res = await this.http.getHtml(FORUM_BASE, {
      query: { act: "qms", mid: memberId },
      signal,
    });
    return parseQmsDialogs(res.text, memberId);
  }

  async getQmsThread(opts: { threadId: number; memberId?: number; signal?: AbortSignal }): Promise<QmsThreadResult> {
    await this.prepareSession(opts.signal);
    this.requireAuth("QMS Thread");
    const res = await this.http.getHtml(FORUM_BASE, {
      query: {
        act: "qms",
        ...(opts.memberId !== undefined ? { mid: opts.memberId } : {}),
        t: opts.threadId,
      },
      signal: opts.signal,
    });
    return parseQmsMessages(res.text, {
      thread_id: opts.threadId,
      member_id: opts.memberId,
      max_text_length: DEFAULT_MAX_POST_LENGTH,
    });
  }

  /** Sends a QMS message in an existing thread (single non-retried POST). */
  async sendQmsMessage(opts: {
    threadId: number;
    memberId?: number;
    message: string;
    afterMessageId?: number;
  }): Promise<ActionFeedback> {
    await this.prepareSession();
    this.requireAuth("Send QMS Message");
    const body = opts.message.trim();
    if (!body) {
      throw new FourPdaError("Message cannot be empty.", { code: "INVALID_PARAM" });
    }

    const res = await this.http.postForm(
      `${FORUM_BASE}?act=qms-xhr&`,
      {
        action: "send-message",
        ...(opts.memberId !== undefined ? { mid: opts.memberId } : {}),
        t: opts.threadId,
        message: body,
        ...(opts.afterMessageId !== undefined ? { "after-message": opts.afterMessageId } : {}),
      },
      { formEncoding: "cp1251" },
    );

    const envelope = parseQmsXhrEnvelope(res.text);
    const parsedNew = envelope.content_html
      ? parseQmsMessages(envelope.content_html, { thread_id: opts.threadId, member_id: opts.memberId })
      : undefined;

    if (envelope.data) {
      const d = envelope.data;
      const errMsg =
        (typeof d.error === "string" && d.error.trim()) ||
        (typeof d.err === "string" && d.err.trim()) ||
        (typeof d.message === "string" && (d.status === "error" || d.ok === false) ? d.message.trim() : "");
      if (errMsg || d.ok === false || d.status === "error") {
        return { ok: false, error: errMsg || "4PDA rejected the QMS message." };
      }
      return { ok: true, message: "Message sent." };
    }
    if (parsedNew?.messages.length) {
      return { ok: true, message: "Message sent." };
    }
    return parseActionError(res.text);
  }

  /** Creates a new QMS conversation thread (single non-retried POST). */
  async createQmsThread(opts: {
    username: string;
    title: string;
    message: string;
  }): Promise<ActionFeedback & { thread_id?: number; member_id?: number }> {
    await this.prepareSession();
    this.requireAuth("New QMS Conversation");
    const username = opts.username.trim().replace(/^@+/, "");
    const title = opts.title.trim();
    const message = opts.message.trim();
    if (!username || !title || !message) {
      throw new FourPdaError("Recipient username, subject, and message are required.", { code: "INVALID_PARAM" });
    }

    const res = await this.http.postForm(
      `${FORUM_BASE}?act=qms&action=create-thread`,
      {
        username,
        title,
        message,
        do: "Отправить",
      },
      { formEncoding: "cp1251" },
    );
    const feedback = parseActionError(res.text);
    const tidMatch = res.finalUrl.match(/[?&]t=(\d+)/i);
    const midMatch = res.finalUrl.match(/[?&]mid=(\d+)/i);
    return {
      ...feedback,
      ...(tidMatch ? { thread_id: Number(tidMatch[1]) } : {}),
      ...(midMatch ? { member_id: Number(midMatch[1]) } : {}),
    };
  }

  /** Builds a client-side 4PDA BBCode quote block for replying to a specific post. */
  buildQuoteBbcode(post: ForumPost): string {
    const snippet = truncateText(post.text.replace(/\s+/g, " ").trim(), 400).text;
    const safeAuthor = post.author.replace(/[[\]"]/g, "");
    const safeDate = post.date.replace(/[[\]"]/g, "");
    return `[quote name="${safeAuthor}" date="${safeDate}" post="${post.post_id}"]\n${snippet}\n[/quote]\n`;
  }

  /** Posts a reply to a 4PDA topic (single non-retried multipart POST with CSRF auth_key). */
  async replyToTopic(opts: {
    topicId: number;
    message: string;
    quotePost?: ForumPost;
  }): Promise<ActionFeedback & { post_id?: number; final_url?: string }> {
    await this.prepareSession();
    this.requireAuth("Reply to Topic");

    const message = opts.message.trim();
    if (!message) {
      throw new FourPdaError("Reply message cannot be empty.", { code: "INVALID_PARAM" });
    }

    const tid = extractTopicId(opts.topicId);
    const topicRes = await this.http.getHtml(`${FORUM_BASE}?showtopic=${tid}`);
    const topicMeta = parseTopicPage(topicRes.text, { fallback_topic_id: tid, max_post_length: 120 });
    const fid = topicMeta.forum_id;
    const authKey = topicMeta.auth_key || (await this.ensureAuthKey(`${FORUM_BASE}?showtopic=${tid}`));
    if (!fid) {
      throw new FourPdaError(`Could not determine forum ID for topic ${tid}.`, { code: "PARSE_ERROR" });
    }

    const bodyText = opts.quotePost ? `${this.buildQuoteBbcode(opts.quotePost)}${message}` : message;
    const st = Math.max(0, (topicMeta.total_pages - 1) * 20);
    const fields: MultipartField[] = [
      { name: "act", value: "Post" },
      { name: "CODE", value: "03" },
      { name: "f", value: String(fid) },
      { name: "t", value: String(tid) },
      { name: "st", value: String(st) },
      { name: "p", value: "0" },
      { name: "auth_key", value: authKey },
      { name: "Post", value: bodyText },
      { name: "enablesig", value: "yes" },
      { name: "enableemo", value: "yes" },
      { name: "enable-emo-sig-flag", value: "1" },
      { name: "removeattachid", value: "0" },
      { name: "MAX_FILE_SIZE", value: "0" },
      { name: "parent_id", value: "0" },
      { name: "ed-0_wysiwyg_used", value: "0" },
      { name: "editor_ids[]", value: "ed-0" },
      { name: "iconid", value: "0" },
      { name: "file-list", value: "" },
    ];

    const res = await this.http.postMultipart(FORUM_BASE, fields, {
      formEncoding: "cp1251",
      headers: { referer: `${FORUM_BASE}?showtopic=${tid}` },
    });
    const feedback = parseActionError(res.text);
    const entryMatch = res.finalUrl.match(/#entry(\d+)/i) || res.finalUrl.match(/[?&]p=(\d+)/i);
    return {
      ...feedback,
      ...(entryMatch ? { post_id: Number(entryMatch[1]) } : {}),
      final_url: res.finalUrl,
    };
  }

  /** Votes on a post's karma (+1 / -1) without automatic retries. */
  async votePostKarma(postId: number, vote: "up" | "down"): Promise<ActionFeedback> {
    await this.prepareSession();
    this.requireAuth("Vote Post Karma");
    const pid = extractPostId(postId);
    const res = await this.http.request(`${SITE_ORIGIN}/forum/zka.php`, {
      method: "GET",
      retries: 1,
      idempotent: false,
      query: { i: pid, v: vote === "up" ? 1 : -1 },
    });
    return parseActionError(res.text);
  }

  /** Changes a user's forum reputation (+1 / -1) with a reason (single non-retried POST). */
  async changeUserReputation(opts: {
    userId: number;
    vote: "up" | "down";
    reason: string;
    postId?: number;
  }): Promise<ActionFeedback> {
    await this.prepareSession();
    this.requireAuth("Change User Reputation");
    const reason = opts.reason.trim();
    if (!reason) {
      throw new FourPdaError("Please provide a reason for the reputation change.", { code: "INVALID_PARAM" });
    }
    const uid = extractUserId(opts.userId);
    const res = await this.http.postForm(
      FORUM_BASE,
      {
        act: "rep",
        mid: uid,
        type: opts.vote === "up" ? "add" : "minus",
        message: reason,
        ...(opts.postId ? { p: extractPostId(opts.postId) } : {}),
      },
      { formEncoding: "cp1251" },
    );
    return parseActionError(res.text);
  }

  /** Parses arbitrary forum or topic URL/ID helpers re-exported for UI components. */
  parseTopicInput(input: string): { topic_id: number; post_id?: number; st?: number } {
    return parseTopicRef(input);
  }

  parseForumInput(input: string): number {
    return extractForumId(input);
  }
}

export const fourPda = new FourPdaService();

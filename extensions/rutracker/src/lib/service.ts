import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { readCachedForumTree, recordRecentTopic, writeCachedForumTree } from "./cache";
import { resolveSessionConfig, updateStoredAccountMeta } from "./cookies";
import { decodeResponseBuffer } from "./encoding";
import { RuTrackerError, isAbortError, raceWithAbort } from "./errors";
import { RuTrackerHttp, extractQuickAuthMeta } from "./http";
import { checkApiError, parseApiCatForumTree, parseApiTorTopicData } from "./parsers/api";
import { extractForumMessage, isLoginRequiredPage } from "./parsers/common";
import { parseActionResult, parseBookmarksPage, parsePmFolder, parsePmMessage } from "./parsers/social";
import { parseFilelistHtml, parseTopicPage, validateBencodeTorrent } from "./parsers/topic";
import { parseForumIndex, parseTrackerSearch, parseViewForum } from "./parsers/tracker";
import type {
  ActionFeedback,
  ApiCatForumTreeRaw,
  ApiTorTopicDataRaw,
  BookmarksPageResult,
  DownloadTorrentResult,
  ExtensionPreferences,
  FilelistResult,
  ForumTreeItem,
  ForumTreeParsed,
  PmFolder,
  PmFolderResult,
  PmMessageResult,
  ResolvedSessionConfig,
  SessionStatusResult,
  TopicPageResult,
  TrackerSearchPageResult,
  TrackerSortField,
  TrackerSortOrder,
  ViewForumPageResult,
  ViewForumSortField,
} from "./types";
import { buildDlUrl, buildMagnetUrl, buildTopicUrl, buildViewForumUrl, parseTopicInput } from "./urls";

const TRACKER_SORT_MAP: Record<TrackerSortField, number> = {
  date: 1,
  title: 2,
  downloads: 4,
  size: 7,
  seeders: 10,
  leechers: 11,
};

const TRACKER_ORDER_MAP: Record<TrackerSortOrder, number> = {
  asc: 1,
  desc: 2,
};

const VIEWFORUM_SORT_MAP: Record<ViewForumSortField, number> = {
  last_post: 0,
  title: 1,
  created: 2,
};

const DEFAULT_TORRENT_MAX_BYTES = 15 * 1024 * 1024;
const TORRENT_TIMEOUT_MS = 30_000;

// Deduplicated in-flight forum tree fetches keyed by siteOrigin + proxyDisplay (StrictMode-safe).
const inFlightForumTree = new Map<string, Promise<ForumTreeParsed>>();

async function createClient(prefs: ExtensionPreferences): Promise<{
  config: ResolvedSessionConfig;
  http: RuTrackerHttp;
}> {
  const config = await resolveSessionConfig(prefs);
  return { config, http: new RuTrackerHttp(config) };
}

function forumIndexToTree(categories: ReturnType<typeof parseForumIndex>, siteOrigin: string): ForumTreeParsed {
  const outCategories = categories.map((c) => ({ id: c.id, title: c.title }));
  const outForums: ForumTreeItem[] = [];
  const seen = new Set<number>();

  for (const cat of categories) {
    for (const f of cat.forums) {
      if (!seen.has(f.id)) {
        seen.add(f.id);
        outForums.push({
          id: f.id,
          name: f.name,
          category_id: cat.id,
          category_name: cat.title,
          depth: 0,
          url: buildViewForumUrl(f.id, { siteOrigin }),
        });
      }
      if (f.subforums) {
        for (const sf of f.subforums) {
          if (seen.has(sf.id)) continue;
          seen.add(sf.id);
          outForums.push({
            id: sf.id,
            name: sf.name,
            category_id: cat.id,
            category_name: cat.title,
            depth: 1,
            parent_id: f.id,
            url: buildViewForumUrl(sf.id, { siteOrigin }),
          });
        }
      }
    }
  }

  return { categories: outCategories, forums: outForums };
}

/**
 * Loads RuTracker's category & forum hierarchy from `api.rutracker.cc/v1/static/cat_forum_tree`
 * (falling back to `index.php` HTML if the public API is unavailable).
 * StrictMode-safe: shared in-flight promise runs without caller's AbortSignal and each caller uses `raceWithAbort`.
 */
export async function getForumTree(
  prefs: ExtensionPreferences,
  opts?: { forceRefresh?: boolean; signal?: AbortSignal },
): Promise<{ tree: ForumTreeParsed; cachedAt: number | null; fromCache: boolean }> {
  const { config, http } = await createClient(prefs);
  const cached = readCachedForumTree(config.siteOrigin);
  if (!opts?.forceRefresh && cached?.fresh) {
    return { tree: cached.data, cachedAt: cached.cachedAt, fromCache: true };
  }

  const dedupeKey = `${config.siteOrigin}|${config.proxyDisplay ?? "direct"}`;
  let shared = inFlightForumTree.get(dedupeKey);
  if (!shared) {
    const work = (async (): Promise<ForumTreeParsed> => {
      try {
        const raw = await http.getApiJson<ApiCatForumTreeRaw>("static/cat_forum_tree", undefined, {
          timeoutMs: 20_000,
        });
        const err = checkApiError(raw);
        if (!err.hasError) {
          const parsed = parseApiCatForumTree(raw, config.siteOrigin);
          if (parsed.forums.length > 0) {
            writeCachedForumTree(config.siteOrigin, parsed);
            return parsed;
          }
        }
      } catch {
        // Fall through to live index.php HTML parsing.
      }

      const htmlRes = await http.getHtml(`${http.getForumBase()}/index.php`, {
        bucket: "forum",
        timeoutMs: 20_000,
      });
      const categories = parseForumIndex(htmlRes.text, config.siteOrigin);
      const tree = forumIndexToTree(categories, config.siteOrigin);
      if (tree.forums.length === 0) {
        throw new RuTrackerError("Failed to load RuTracker forum categories.", {
          code: "API_ERROR",
          url: htmlRes.finalUrl,
          hint: "Check your network connection, HTTP/HTTPS Proxy URL, or session cookies.",
        });
      }
      writeCachedForumTree(config.siteOrigin, tree);
      return tree;
    })();
    work.catch(() => {});
    shared = work.finally(() => {
      if (inFlightForumTree.get(dedupeKey) === shared) {
        inFlightForumTree.delete(dedupeKey);
      }
    });
    shared.catch(() => {});
    inFlightForumTree.set(dedupeKey, shared);
  }

  try {
    const tree = await raceWithAbort(shared, opts?.signal);
    return { tree, cachedAt: Date.now(), fromCache: false };
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached) {
      return { tree: cached.data, cachedAt: cached.cachedAt, fromCache: true };
    }
    throw err;
  }
}

function getCategoryForumIds(tree: ForumTreeParsed, categoryId: number): number[] {
  return tree.forums
    .filter((f) => f.category_id === categoryId)
    .map((f) => f.id)
    .slice(0, 200);
}

/**
 * Searches RuTracker's `tracker.php` index with optional category filter, sort field, and pagination.
 * Supports page 1 (`POST tracker.php`, marked `idempotent: true`) and subsequent pages via `search_id` + `start`.
 */
export async function searchTrackerPage(
  prefs: ExtensionPreferences,
  opts: {
    query: string;
    categoryId?: number;
    forumIds?: number[];
    sort: TrackerSortField;
    order?: TrackerSortOrder;
    page: number;
    searchId?: string;
    signal?: AbortSignal;
  },
): Promise<TrackerSearchPageResult> {
  const { config, http } = await createClient(prefs);
  const page = Math.max(1, Math.min(10, opts.page));

  if (page > 1 && opts.searchId) {
    const startOffset = (page - 1) * 50;
    const res = await http.getHtml(`${http.getForumBase()}/tracker.php`, {
      query: {
        search_id: opts.searchId,
        start: startOffset,
      },
      queryEncoding: "utf8",
      bucket: "search",
      signal: opts.signal,
    });
    if (isLoginRequiredPage(res.text, res.finalUrl)) {
      throw new RuTrackerError("RuTracker tracker search requires an authenticated session.", {
        code: "AUTH_REQUIRED",
        url: res.finalUrl,
        hint: "Sign in to RuTracker in any desktop browser and save your session cookies in Cookie Manager or Extension Preferences.",
      });
    }
    return parseTrackerSearch(res.text, page, config.siteOrigin);
  }

  let effectiveForumIds = opts.forumIds;
  if ((!effectiveForumIds || effectiveForumIds.length === 0) && opts.categoryId !== undefined) {
    try {
      const { tree } = await getForumTree(prefs, { signal: opts.signal });
      const catForums = getCategoryForumIds(tree, opts.categoryId);
      if (catForums.length > 0) {
        effectiveForumIds = catForums;
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
    }
  }

  const trimmedQuery = opts.query.trim();
  const trackerParams: Record<string, string | number | Array<string | number> | undefined> = {
    "f[]": effectiveForumIds && effectiveForumIds.length > 0 ? effectiveForumIds : [-1],
    o: TRACKER_SORT_MAP[opts.sort],
    s: TRACKER_ORDER_MAP[opts.order ?? "desc"],
    tm: -1,
    ...(trimmedQuery ? { nm: trimmedQuery } : {}),
  };

  const res = await http.postForm(`${http.getForumBase()}/tracker.php`, trackerParams, {
    formEncoding: "cp1251",
    keepBrackets: true,
    bucket: "search",
    idempotent: true,
    retries: 3,
    signal: opts.signal,
  });

  if (res.status < 200 || res.status >= 400) {
    throw new RuTrackerError(`HTTP ${res.status} searching RuTracker tracker.`, {
      status: res.status,
      code: res.status === 404 ? "NOT_FOUND" : "HTTP_ERROR",
      url: res.finalUrl,
      hint:
        res.status === 403
          ? "Check your RuTracker session cookies and Browser User-Agent in Cookie Manager or Extension Preferences."
          : undefined,
    });
  }

  if (isLoginRequiredPage(res.text, res.finalUrl)) {
    throw new RuTrackerError("RuTracker tracker search requires an authenticated session.", {
      code: "AUTH_REQUIRED",
      url: res.finalUrl,
      hint: "Sign in to RuTracker in any desktop browser and save your session cookies in Cookie Manager or Extension Preferences.",
    });
  }

  const parsed = parseTrackerSearch(res.text, 1, config.siteOrigin);
  if (page > 1 && parsed.search_id && page <= parsed.total_pages) {
    return searchTrackerPage(prefs, {
      ...opts,
      searchId: parsed.search_id,
    });
  }
  return parsed;
}

export async function getForumTopicsPage(
  prefs: ExtensionPreferences,
  opts: {
    forumId: number;
    page: number;
    sort?: ViewForumSortField;
    signal?: AbortSignal;
  },
): Promise<ViewForumPageResult> {
  const { config, http } = await createClient(prefs);
  const page = Math.max(1, opts.page);
  const url = buildViewForumUrl(opts.forumId, {
    start: page > 1 ? (page - 1) * 50 : undefined,
    sort: opts.sort ? VIEWFORUM_SORT_MAP[opts.sort] : undefined,
    order: 0,
    siteOrigin: config.siteOrigin,
  });

  const res = await http.getHtml(url, { bucket: "forum", signal: opts.signal });
  const parsed = parseViewForum(res.text, opts.forumId, page, config.siteOrigin);
  if (parsed.topics.length === 0 && !parsed.subforums?.length && parsed.forum_message) {
    throw new RuTrackerError(parsed.forum_message, {
      code: "NOT_FOUND",
      url: parsed.url,
    });
  }
  return parsed;
}

/**
 * Inspects a RuTracker topic by URL, numeric ID, 40-hex infohash, or magnet link.
 * Automatically falls back to the public `api.rutracker.cc/v1/get_tor_topic_data` endpoint
 * when a numeric topic ID is provided and the live forum page cannot be fetched.
 */
export async function inspectTopic(
  prefs: ExtensionPreferences,
  opts: {
    topicRef: string | number;
    page?: number;
    signal?: AbortSignal;
  },
): Promise<TopicPageResult> {
  const { config, http } = await createClient(prefs);
  const parsedRef = parseTopicInput(opts.topicRef);
  const requestedPage = Math.max(1, opts.page ?? (parsedRef.start ? Math.floor(parsedRef.start / 30) + 1 : 1));

  let targetUrl: string;
  if (parsedRef.info_hash && !parsedRef.topic_id) {
    targetUrl = `${http.getForumBase()}/viewtopic.php?h=${parsedRef.info_hash}`;
  } else if (parsedRef.post_id && !parsedRef.topic_id) {
    targetUrl = buildTopicUrl(0, { postId: parsedRef.post_id, siteOrigin: config.siteOrigin });
  } else {
    targetUrl = buildTopicUrl(parsedRef.topic_id!, {
      start: requestedPage > 1 ? (requestedPage - 1) * 30 : parsedRef.start,
      siteOrigin: config.siteOrigin,
    });
  }

  try {
    const res = await http.getHtml(targetUrl, { bucket: "forum", signal: opts.signal });
    const pageData = parseTopicPage(
      res.text,
      parsedRef.topic_id,
      {
        spoilers: "expand",
        include_quotes: true,
        max_post_length: 25_000,
      },
      requestedPage,
      config.siteOrigin,
    );

    if (!pageData.topic_id || (pageData.posts.length === 0 && !pageData.torrent && pageData.forum_message)) {
      throw new RuTrackerError(pageData.forum_message || `Topic ${opts.topicRef} was not found.`, {
        code: "NOT_FOUND",
        url: res.finalUrl,
      });
    }

    recordRecentTopic({
      topic_id: pageData.topic_id,
      title: pageData.title,
      forum_name: pageData.torrent?.forum_name ?? pageData.breadcrumbs[pageData.breadcrumbs.length - 1]?.title,
      size_human: pageData.torrent?.size_human,
    });

    return pageData;
  } catch (liveErr) {
    if (isAbortError(liveErr)) throw liveErr;

    // Fallback to public api.rutracker.cc metadata when we have a numeric topic_id
    if (parsedRef.topic_id && requestedPage === 1) {
      const apiMeta = await fetchTopicViaPublicApi(http, prefs, parsedRef.topic_id, config.siteOrigin, opts.signal);
      if (apiMeta) {
        const reason =
          liveErr instanceof RuTrackerError && liveErr.code === "CLOUDFLARE_CHALLENGE"
            ? "Live forum page required Cloudflare verification"
            : liveErr instanceof Error
              ? liveErr.message
              : "Live forum page could not be reached";
        const result: TopicPageResult = {
          topic_id: parsedRef.topic_id,
          ...(apiMeta.forum_id ? { forum_id: apiMeta.forum_id } : {}),
          title: apiMeta.title || `Topic #${parsedRef.topic_id}`,
          url: buildTopicUrl(parsedRef.topic_id, { siteOrigin: config.siteOrigin }),
          breadcrumbs: apiMeta.forum_name
            ? [
                {
                  title: apiMeta.forum_name,
                  url: apiMeta.forum_id
                    ? buildViewForumUrl(apiMeta.forum_id, { siteOrigin: config.siteOrigin })
                    : http.getForumBase(),
                  ...(apiMeta.forum_id ? { forum_id: apiMeta.forum_id } : {}),
                },
              ]
            : [],
          torrent: apiMeta,
          page: 1,
          total_pages: 1,
          has_next: false,
          posts: [],
          fallback_notice: `${reason}. Showing public metadata from api.rutracker.cc (full post descriptions and comments require live forum access).`,
          data_source: "api_fallback",
        };
        recordRecentTopic({
          topic_id: result.topic_id,
          title: result.title,
          forum_name: apiMeta.forum_name,
          size_human: apiMeta.size_human,
        });
        return result;
      }
    }

    throw liveErr;
  }
}

async function fetchTopicViaPublicApi(
  http: RuTrackerHttp,
  prefs: ExtensionPreferences,
  topicId: number,
  siteOrigin: string,
  signal?: AbortSignal,
) {
  try {
    const raw = await http.getApiJson<ApiTorTopicDataRaw>(
      "get_tor_topic_data",
      { by: "topic_id", val: String(topicId) },
      { timeoutMs: 12_000, signal },
    );
    const parsed = parseApiTorTopicData(raw, siteOrigin);
    if (parsed.disabled || parsed.error) return null;
    const meta = parsed.torrents.get(topicId);
    if (!meta) return null;

    if (meta.forum_id && !meta.forum_name) {
      const cached = readCachedForumTree(siteOrigin);
      const forum = cached?.data.forums.find((f) => f.id === meta.forum_id);
      if (forum) {
        meta.forum_name = forum.name;
      } else {
        try {
          const { tree } = await getForumTree(prefs, { signal });
          const found = tree.forums.find((f) => f.id === meta.forum_id);
          if (found) meta.forum_name = found.name;
        } catch {
          // Non-fatal enrichment
        }
      }
    }
    return meta;
  } catch (err) {
    if (isAbortError(err)) throw err;
    return null;
  }
}

export async function getTopicFilelist(
  prefs: ExtensionPreferences,
  topicId: number,
  signal?: AbortSignal,
): Promise<FilelistResult> {
  const { config, http } = await createClient(prefs);
  const res = await http.postForm(
    `${http.getForumBase()}/viewtorrent.php`,
    { t: topicId },
    {
      formEncoding: "utf8",
      decodeCharset: "utf-8",
      defaultCharset: "utf-8",
      bucket: "forum",
      idempotent: true,
      retries: 3,
      signal,
      headers: {
        Referer: buildTopicUrl(topicId, { siteOrigin: config.siteOrigin }),
      },
    },
  );

  if (res.status < 200 || res.status >= 300) {
    throw new RuTrackerError(`HTTP ${res.status} fetching file list for topic #${topicId}.`, {
      status: res.status,
      code: "HTTP_ERROR",
      url: res.finalUrl,
    });
  }

  const parsed = parseFilelistHtml(res.text, topicId);
  if (parsed.total_files === 0 && parsed.total_dirs === 0) {
    const msg = extractForumMessage(res.text);
    const plainErr = res.text
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (msg || (plainErr && plainErr.length < 300 && !res.text.includes("ftree"))) {
      throw new RuTrackerError(msg || plainErr || `No torrent file list is available for topic #${topicId}.`, {
        code: "NOT_FOUND",
        url: res.finalUrl,
        hint: "This topic may not have a registered torrent attachment.",
      });
    }
  }

  return parsed;
}

function sanitizeFilename(raw: string): string {
  const base = path.basename(raw.replace(/\\/g, "/")).trim();
  const withoutControls = Array.from(base, (ch) => (ch.charCodeAt(0) < 32 ? "_" : ch)).join("");
  const cleaned = withoutControls
    .replace(/[<>:"/\\|?*]/g, "_")
    .replace(/^\.+/, "_")
    .trim();
  return cleaned || "download.torrent";
}

function extractFilenameFromContentDisposition(cd?: string | null): string | undefined {
  if (!cd) return undefined;
  const star = cd.match(/filename\*\s*=\s*(?:UTF-8''|windows-1251'')?([^;\r\n]+)/i);
  if (star) {
    const rawVal = star[1].trim().replace(/^["']|["']$/g, "");
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  const quoted = cd.match(/filename\s*=\s*"([^"]+)"/i) || cd.match(/filename\s*=\s*([^;\r\n]+)/i);
  return quoted ? quoted[1].trim() : undefined;
}

function resolveUniqueFilePath(dir: string, filename: string): string {
  const safeName = sanitizeFilename(filename);
  const parsed = path.parse(safeName);
  let candidate = path.join(dir, safeName);
  let counter = 1;
  while (fs.existsSync(candidate) && counter < 1000) {
    candidate = path.join(dir, `${parsed.name} (${counter})${parsed.ext || ".torrent"}`);
    counter += 1;
  }
  return candidate;
}

function writeBufferAtomically(buf: Buffer, finalPath: string): { bytesWritten: number; sha256: string } {
  fs.mkdirSync(path.dirname(finalPath), { recursive: true });
  const tmpPath = `${finalPath}.rt-tmp-${process.pid}-${crypto.randomBytes(6).toString("hex")}`;
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  try {
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, finalPath);
    return { bytesWritten: buf.byteLength, sha256 };
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // Ignore temp file cleanup error.
    }
    throw new RuTrackerError(`Failed to save .torrent file: ${err instanceof Error ? err.message : String(err)}`, {
      code: "FILE_ERROR",
    });
  }
}

/**
 * Downloads an authenticated `.torrent` file from `dl.php?t=<topicId>`,
 * verifies bencode integrity + SHA-1 infohash, and writes atomically to the configured Download folder.
 */
export async function downloadTorrentFile(
  prefs: ExtensionPreferences,
  topicId: number,
  signal?: AbortSignal,
): Promise<DownloadTorrentResult> {
  const { config, http } = await createClient(prefs);
  const dlUrl = buildDlUrl(topicId, config.siteOrigin);

  const res = await http.request(dlUrl, {
    method: "GET",
    binary: true,
    sendCookies: true,
    followRedirects: true,
    bucket: "media",
    maxBytes: DEFAULT_TORRENT_MAX_BYTES,
    timeoutMs: TORRENT_TIMEOUT_MS,
    retries: 2,
    signal,
    headers: {
      Accept: "application/x-bittorrent, application/octet-stream, */*;q=0.8",
      Referer: buildTopicUrl(topicId, { siteOrigin: config.siteOrigin }),
    },
  });

  if (res.status < 200 || res.status >= 300) {
    throw new RuTrackerError(`HTTP ${res.status} downloading .torrent for topic #${topicId}.`, {
      status: res.status,
      code: res.status === 404 ? "NOT_FOUND" : "HTTP_ERROR",
      url: res.finalUrl,
      hint:
        res.status === 403
          ? "Check your RuTracker session cookies and Browser User-Agent in Cookie Manager or Extension Preferences."
          : undefined,
    });
  }

  const ctRaw = Array.isArray(res.headers["content-type"])
    ? res.headers["content-type"][0]
    : res.headers["content-type"] || "application/x-bittorrent";
  const contentType = ctRaw.split(";")[0].trim().toLowerCase() || "application/x-bittorrent";

  if (contentType.includes("text/html")) {
    const { text: html } = decodeResponseBuffer(res.buffer, ctRaw, "windows-1251");
    const isGuest =
      isLoginRequiredPage(html, res.finalUrl) || /Для скачивания.*войдите|введите.*имя.*пароль|login\.php/i.test(html);
    if (isGuest || !http.hasAuthCookies()) {
      throw new RuTrackerError(`Sign in to download the .torrent file for topic #${topicId}.`, {
        code: "AUTH_REQUIRED",
        url: res.finalUrl,
        hint: "Export RuTracker cookies from your desktop browser and save them in Session & Cookie Manager or Extension Preferences.",
      });
    }
    throw new RuTrackerError(
      `dl.php returned HTML instead of a .torrent file for topic #${topicId} (the torrent may be closed or deleted).`,
      {
        code: "INVALID_TORRENT",
        url: res.finalUrl,
      },
    );
  }

  const check = validateBencodeTorrent(res.buffer);
  if (!check.valid) {
    throw new RuTrackerError(`Downloaded file failed .torrent validation: ${check.reason}`, {
      code: "INVALID_TORRENT",
      url: res.finalUrl,
    });
  }

  const cdHeader = Array.isArray(res.headers["content-disposition"])
    ? res.headers["content-disposition"][0]
    : res.headers["content-disposition"];
  const rawName = extractFilenameFromContentDisposition(cdHeader) || `[rutracker.org].t${topicId}.torrent`;
  const finalPath = resolveUniqueFilePath(config.downloadDirectory, rawName);
  const { bytesWritten, sha256 } = writeBufferAtomically(res.buffer, finalPath);

  return {
    topic_id: topicId,
    output_path: finalPath,
    filename: path.basename(finalPath),
    bytes_written: bytesWritten,
    sha256,
    content_type: contentType,
    source_url: res.finalUrl,
    ...(check.infoHash ? { info_hash: check.infoHash, magnet: buildMagnetUrl(check.infoHash) } : {}),
  };
}

export async function getSessionStatus(
  prefs: ExtensionPreferences,
  verify = true,
  signal?: AbortSignal,
): Promise<SessionStatusResult> {
  const { config, http } = await createClient(prefs);
  const base: SessionStatusResult = {
    logged_in: Boolean(config.hasAuthCookies && config.account?.username),
    verified: false,
    ...(config.account?.username ? { username: config.account.username } : {}),
    ...(config.account?.user_id ? { user_id: config.account.user_id } : {}),
    has_form_token: false,
    has_auth_cookies: config.hasAuthCookies,
    has_cf_clearance: config.hasCfClearance,
    cookie_names: config.cookieNames,
    cookie_source: config.cookieSource,
    cookie_source_label: config.cookieSourceLabel,
    site_origin: config.siteOrigin,
    ...(config.proxyDisplay ? { proxy_display: config.proxyDisplay } : {}),
    download_directory: config.downloadDirectory,
    user_agent: config.userAgent,
    ...(config.account?.verified_at ? { verified_at: config.account.verified_at } : {}),
  };

  if (!verify) return base;

  try {
    const res = await http.getHtml(`${http.getForumBase()}/index.php`, {
      bucket: "forum",
      signal,
    });
    const meta = extractQuickAuthMeta(res.text);
    const verifiedAt = new Date().toISOString();
    if (meta.logged_in && meta.username && config.cookieSource === "local_storage") {
      await updateStoredAccountMeta({
        username: meta.username,
        ...(meta.user_id ? { user_id: meta.user_id } : {}),
        verified_at: verifiedAt,
      });
    }
    return {
      ...base,
      logged_in: meta.logged_in,
      verified: true,
      username: meta.username,
      user_id: meta.user_id,
      has_form_token: Boolean(meta.form_token),
      pm_unread: meta.pm_unread,
      verified_at: verifiedAt,
      ...(!meta.logged_in && config.hasAuthCookies
        ? {
            warning:
              "A bb_session cookie is configured, but RuTracker treated this request as a guest. Refresh cookies from your browser.",
          }
        : {}),
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      ...base,
      verified: false,
      warning: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function listBookmarksPage(
  prefs: ExtensionPreferences,
  page = 1,
  signal?: AbortSignal,
): Promise<BookmarksPageResult> {
  const { config, http } = await createClient(prefs);
  const start = page > 1 ? (page - 1) * 50 : undefined;
  const res = await http.getHtml(`${http.getForumBase()}/bookmarks.php`, {
    query: start ? { start } : undefined,
    bucket: "forum",
    signal,
  });

  if (isLoginRequiredPage(res.text, res.finalUrl)) {
    throw new RuTrackerError("Sign in to view your RuTracker bookmarks.", {
      code: "AUTH_REQUIRED",
      url: res.finalUrl,
      hint: "Paste your RuTracker cookies in Session & Cookie Manager or Extension Preferences.",
    });
  }

  return parseBookmarksPage(res.text, page, config.siteOrigin);
}

/**
 * Adds or removes a topic bookmark on RuTracker.
 * Write-replay safe: does NOT pass `idempotent: true`, so POST mutations are never replayed after connect.
 * Drops caller AbortSignal before the mutating POST so UI unmount cannot leave half-applied state.
 */
export async function mutateBookmark(
  prefs: ExtensionPreferences,
  action: "add" | "remove",
  topicId: number,
  forumId?: number,
): Promise<ActionFeedback> {
  const { config, http } = await createClient(prefs);
  let targetForumId = forumId;
  let token = http.getFormToken();

  if (!targetForumId || !token) {
    const tRes = await http.getHtml(buildTopicUrl(topicId, { siteOrigin: config.siteOrigin }), {
      bucket: "forum",
    });
    if (isLoginRequiredPage(tRes.text, tRes.finalUrl)) {
      throw new RuTrackerError("Sign in to manage RuTracker bookmarks.", {
        code: "AUTH_REQUIRED",
        url: tRes.finalUrl,
      });
    }
    const parsedTopic = parseTopicPage(tRes.text, topicId, { max_post_length: 100 }, 1, config.siteOrigin);
    if (!targetForumId) targetForumId = parsedTopic.forum_id;
    if (parsedTopic.form_token) token = parsedTopic.form_token;
  }

  if (!token) {
    token = await http.ensureFormToken();
  }
  if (!targetForumId) {
    throw new RuTrackerError(`Could not determine forum ID for topic #${topicId}.`, {
      code: "INVALID_PARAM",
    });
  }

  const postRes = await http.postForm(
    `${http.getForumBase()}/bookmarks.php`,
    {
      action: action === "add" ? "bookmark_add" : "bookmark_delete",
      topic_id: topicId,
      forum_id: targetForumId,
      request_origin: "from_topic_page",
      form_token: token,
    },
    {
      formEncoding: "cp1251",
      bucket: "forum",
      idempotent: false,
      headers: {
        Referer: buildTopicUrl(topicId, { siteOrigin: config.siteOrigin }),
      },
    },
  );

  if (postRes.status < 200 || postRes.status >= 400) {
    throw new RuTrackerError(`HTTP ${postRes.status} updating RuTracker bookmark.`, {
      status: postRes.status,
      code: postRes.status === 404 ? "NOT_FOUND" : "HTTP_ERROR",
      url: postRes.finalUrl,
      hint:
        postRes.status === 403
          ? "Check your RuTracker session cookies and Browser User-Agent in Cookie Manager or Extension Preferences."
          : undefined,
    });
  }

  if (isLoginRequiredPage(postRes.text, postRes.finalUrl)) {
    throw new RuTrackerError("Your RuTracker session expired before updating bookmarks.", {
      code: "AUTH_REQUIRED",
      url: postRes.finalUrl,
    });
  }

  const feedback = parseActionResult(postRes.text, postRes.finalUrl, config.siteOrigin);
  if (!feedback.ok) {
    throw new RuTrackerError(feedback.error || "Failed to update RuTracker bookmark.", {
      code: "HTTP_ERROR",
      url: postRes.finalUrl,
    });
  }
  return feedback;
}

export async function listPrivateMessagesPage(
  prefs: ExtensionPreferences,
  folder: PmFolder,
  page = 1,
  signal?: AbortSignal,
): Promise<PmFolderResult> {
  const { config, http } = await createClient(prefs);
  const start = page > 1 ? (page - 1) * 50 : undefined;
  const res = await http.getHtml(`${http.getForumBase()}/privmsg.php`, {
    query: { folder, ...(start ? { start } : {}) },
    bucket: "forum",
    signal,
  });

  if (isLoginRequiredPage(res.text, res.finalUrl)) {
    throw new RuTrackerError("Sign in to read your RuTracker private messages.", {
      code: "AUTH_REQUIRED",
      url: res.finalUrl,
      hint: "Paste your RuTracker cookies in Session & Cookie Manager or Extension Preferences.",
    });
  }

  return parsePmFolder(res.text, folder, page, config.siteOrigin);
}

export async function readPrivateMessage(
  prefs: ExtensionPreferences,
  pmId: number,
  folder: PmFolder,
  signal?: AbortSignal,
): Promise<PmMessageResult> {
  const { config, http } = await createClient(prefs);
  const res = await http.getHtml(`${http.getForumBase()}/privmsg.php`, {
    query: { folder, mode: "read", p: pmId },
    bucket: "forum",
    signal,
  });

  if (isLoginRequiredPage(res.text, res.finalUrl)) {
    throw new RuTrackerError("Sign in to read private messages.", {
      code: "AUTH_REQUIRED",
      url: res.finalUrl,
    });
  }

  const msg = extractForumMessage(res.text);
  if (msg && /не\s+существует|не\s+найден|нет\s+прав/i.test(msg)) {
    throw new RuTrackerError(msg, { code: "NOT_FOUND", url: res.finalUrl });
  }

  return parsePmMessage(res.text, pmId, folder, config.siteOrigin);
}

import { Article } from "./type";
import { DEFAULT_MAX_ARTICLES } from "../constants";
import { FeedError } from "../utils/errors";

const BASE_URL = "https://www.publico.pt/api";
const REQUEST_TIMEOUT_MS = 10_000;

// Público's WAF challenges non-browser HTML requests; sending a browser-like
// User-Agent keeps the JSON API routes reliable if that policy ever tightens.
const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36",
  Accept: "application/json",
};

// The list routes accept `?size=N`, which is undocumented and was found by
// probing. It fails DOWNWARD past its maximum: size=51 returns 10, not 50.
// So an out-of-range value is worse than sending nothing, and clamping is
// load-bearing rather than defensive. Verified live 2026-08-12.
const MIN_PAGE_SIZE = 1;
export const MAX_PAGE_SIZE = 50;

export function clampSize(size: number): number {
  if (!Number.isFinite(size)) {
    return DEFAULT_MAX_ARTICLES;
  }
  return Math.min(MAX_PAGE_SIZE, Math.max(MIN_PAGE_SIZE, Math.trunc(size)));
}

// --- Response validation ---

function isArticleLike(item: unknown): item is Article {
  if (!item || typeof item !== "object") {
    return false;
  }
  const obj = item as Record<string, unknown>;
  return typeof obj.titulo === "string" && typeof obj.url === "string";
}

function validateArticleArray(data: unknown): Article[] {
  if (!Array.isArray(data)) {
    return [];
  }
  return data.filter(isArticleLike);
}

function validateArticle(data: unknown): Article | null {
  return isArticleLike(data) ? data : null;
}

// --- Error classification ---

export function classifyError(error: unknown, context: string): Error {
  if (error instanceof Error) {
    if (error.name === "AbortError") {
      return error;
    }
    if (error.name === "TimeoutError") {
      return new FeedError(
        `${context}: the request took too long. Please try again.`,
        "The request took too long.",
      );
    }
    // Network errors (DNS failure, connection refused, etc.) surface as
    // TypeError from fetch. Keep the original as `cause`: a programming
    // TypeError would otherwise be reported to the user as a network problem
    // with its real message discarded.
    if (error instanceof TypeError) {
      return new FeedError(
        `${context}: could not connect. Please check your internet connection.`,
        "Check your internet connection.",
        { cause: error },
      );
    }
    return error;
  }
  return new Error(`${context}: ${String(error)}`);
}

// --- Shared fetch helpers ---

export async function fetchArticleList(
  url: string,
  context: string,
  size?: number,
): Promise<Article[]> {
  const requestUrl =
    size === undefined ? url : `${url}?size=${clampSize(size)}`;

  try {
    const response = await fetch(requestUrl, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: REQUEST_HEADERS,
    });

    if (!response.ok) {
      throw new FeedError(
        `${context}: HTTP ${response.status} ${response.statusText}`,
        `Público returned HTTP ${response.status}.`,
      );
    }

    const data = await response.json();
    return validateArticleArray(data);
  } catch (error) {
    throw classifyError(error, context);
  }
}

// Five pages of the latest feed are 50 articles, the most Max Articles offers.
const MAX_PAGES = 5;

/**
 * Fetch `?page=2`, `?page=3` and so on until there are `wanted` articles.
 *
 * Stops as soon as a page adds nothing new, so a route that ignores `page`
 * costs one extra request rather than five. Stories are matched by id: one
 * published between two requests pushes another onto the next page, and a
 * repeated id breaks the list.
 */
async function fetchPages(
  url: string,
  context: string,
  wanted: number,
): Promise<Article[]> {
  const seen = new Map<string, Article>();

  for (let page = 1; page <= MAX_PAGES && seen.size < wanted; page++) {
    const pageUrl = page === 1 ? url : `${url}?page=${page}`;

    let articles: Article[];
    try {
      articles = await fetchArticleList(pageUrl, context);
    } catch (error) {
      if (page === 1) {
        throw error;
      }
      // A shorter list beats an error screen over articles already loaded.
      break;
    }

    const before = seen.size;
    for (const article of articles) {
      const key = getArticleId(article) ?? article.url ?? "";
      if (!seen.has(key)) {
        seen.set(key, article);
      }
    }
    if (seen.size === before) {
      break;
    }
  }

  return [...seen.values()].slice(0, wanted);
}

// --- Public API ---

/**
 * The latest feed ignores `size` and always returns 10, so anything more comes
 * from further pages. `page` works since some time between August and December
 * 2026; checked live 2026-12-12.
 */
export async function fetchLatestHeadlines(
  size: number = DEFAULT_MAX_ARTICLES,
): Promise<Article[]> {
  return fetchPages(
    `${BASE_URL}/list/ultimas`,
    "Unable to load latest headlines",
    clampSize(size),
  );
}

export async function fetchTopNews(size?: number): Promise<Article[]> {
  return fetchArticleList(
    `${BASE_URL}/list/destaque`,
    "Unable to load popular news",
    size,
  );
}

/**
 * Fetch a section feed by slug (e.g. "politica", "desporto").
 * `size` is clamped to 1..50; without it the API returns 10.
 */
export async function fetchSection(
  slug: string,
  size?: number,
): Promise<Article[]> {
  return fetchArticleList(
    `${BASE_URL}/list/${encodeURIComponent(slug)}`,
    `Unable to load ${slug}`,
    size,
  );
}

// --- Tag-based search ---
//
// `/api/list/{slug}` accepts TAG slugs, not just sections: slugify the query
// and it returns the articles filed under that topic. Unknown slugs return an
// empty array, which we use as the no-results signal.
//
// `/api/search?q=` is not used on purpose. It matches words up to two letters
// apart and sorts by date, so "ramalho" returns articles about "trabalho".

// prettier-ignore
const PT_STOPWORDS = new Set([
  "a", "o", "as", "os", "um", "uma", "de", "da", "do", "das", "dos",
  "e", "em", "na", "no", "nas", "nos", "ao", "aos", "com", "para",
  "por", "que", "se", "ou",
]);

/** Lowercase, strip accents, collapse non-alphanumerics into hyphens. */
export function slugify(query: string): string {
  return query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Ordered slug candidates to try for a query, widening recall:
 * 1. the full slugified query,
 * 2. the query with Portuguese stopwords removed (e.g. "guerra na ucr\u00e2nia"
 *    also tries "guerra-ucrania").
 */
export function slugCandidates(query: string): string[] {
  const words = query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

  const significant = words.filter((word) => !PT_STOPWORDS.has(word));
  const candidates = [words.join("-")];

  if (significant.length && significant.length !== words.length) {
    candidates.push(significant.join("-"));
  }

  return [...new Set(candidates)].filter(Boolean);
}

export async function searchArticlesByTag(
  query: string,
  size?: number,
): Promise<Article[]> {
  if (!query.trim()) {
    return [];
  }

  const context = "Unable to search articles";
  for (const slug of slugCandidates(query)) {
    const results = await fetchArticleList(
      `${BASE_URL}/list/${slug}`,
      context,
      size,
    );
    if (results.length > 0) {
      return results;
    }
  }

  return [];
}

/**
 * The article id, taken from the payload rather than parsed out of the URL.
 *
 * A previous implementation matched the URL against four regex patterns. Video,
 * multimedia and podcast URLs end in `-YYYYMMDD-HHMMSS`, so the 6+ digit
 * fallback matched the time component and returned a valid but unrelated
 * article id, and ids under six digits matched nothing at all. `id` is present
 * on every item the API returns.
 */
export function getArticleId(article: Article): string | null {
  return article?.id ? String(article.id) : null;
}

/** Whether this is an article's address on publico.pt, and safe to read. */
function isArticlePage(url: string): boolean {
  try {
    const { protocol, hostname, pathname } = new URL(url);
    return (
      protocol === "https:" &&
      (hostname === "publico.pt" || hostname.endsWith(".publico.pt")) &&
      // robots.txt asks every automated reader to stay off the search page.
      !pathname.startsWith("/pesquisa")
    );
  } catch {
    return false;
  }
}

/**
 * Fetch an article's public page, as a visitor who isn't signed in gets it.
 * Only for the one article the user asked to read, never ahead of time.
 */
export async function fetchArticlePage(url: string): Promise<string> {
  const context = "Unable to load article";

  try {
    if (!isArticlePage(url)) {
      throw new FeedError(
        `${context}: ${url} is not on publico.pt`,
        "This address can't be read in Raycast.",
      );
    }

    const response = await fetch(url, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { ...REQUEST_HEADERS, Accept: "text/html" },
      credentials: "omit",
    });

    // The firewall answers with an empty 202 that only a browser can solve.
    if (response.status === 202 || response.headers.has("x-amzn-waf-action")) {
      throw new FeedError(
        `${context}: blocked by Público's firewall`,
        "Público only opens this page in a browser right now.",
      );
    }
    if (!response.ok) {
      throw new FeedError(
        `${context}: HTTP ${response.status} ${response.statusText}`,
        `Público returned HTTP ${response.status}.`,
      );
    }
    return await response.text();
  } catch (error) {
    throw classifyError(error, context);
  }
}

// Fetch article detail by ID
export async function fetchArticleDetail(
  articleId: string,
  signal?: AbortSignal,
): Promise<Article | null> {
  const context = "Unable to load article";

  try {
    if (!articleId) {
      throw new Error("Article ID is required");
    }

    const url = `${BASE_URL}/content/news/${articleId}`;

    // Combine caller's abort signal with timeout
    const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const combinedSignal = signal
      ? AbortSignal.any([signal, timeoutSignal])
      : timeoutSignal;

    const response = await fetch(url, {
      signal: combinedSignal,
      headers: REQUEST_HEADERS,
    });

    if (!response.ok) {
      throw new Error(
        `${context}: HTTP ${response.status} ${response.statusText}`,
      );
    }

    // Read response as text first to handle incomplete JSON gracefully
    const text = await response.text();

    if (!text || text.trim() === "") {
      return null;
    }

    try {
      const data = JSON.parse(text);
      return validateArticle(data);
    } catch {
      console.error("JSON parse error, response was:", text.substring(0, 200));
      return null;
    }
  } catch (error) {
    // Re-throw abort errors without wrapping, they're intentional
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    throw classifyError(error, context);
  }
}

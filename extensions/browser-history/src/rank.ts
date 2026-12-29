export type HistoryRow = {
  url: string;
  title: string;
  visit_count: number;
  typed_count: number;
  last_visit_ms: number;
};

export type Suggestion = {
  kind: "history" | "url" | "search";
  url: string;
  title: string;
  subtitle?: string;
};

type RankedRow = { suggestion: Suggestion; match: number; score: number };

const ADDRESS_PREFIX_MATCH = 100;
// Start of any host label or title word: "gm" -> "Gmail".
const WORD_PREFIX_MATCH = 40;
const SUBSTRING_MATCH = 10;

const DAY_MS = 86_400_000;

const MAX_HISTORY_SUGGESTIONS = 30;

// Names like "node.js" read as addresses, but these are not top-level domains (unlike .py, .md or .sh).
const FILE_NAME =
  /^[^\s/:?#]+\.(js|jsx|mjs|cjs|ts|tsx|json|html|css|scss|php|cpp|java|sql|xml|yml|yaml|toml|csv|txt|log|pdf|png|jpg|exe)$/i;

const withoutScheme = (url: string) => url.toLowerCase().replace(/^[a-z]+:\/\/(www\.)?/, "");

function parseUrl(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

/** Equal for addresses of the same page: scheme, www and trailing slash are ignored, path case is not. */
function pageKey(url: string): string {
  const parsed = parseUrl(url);
  if (!parsed) return url;
  return parsed.host.replace(/^www\./, "") + (parsed.pathname + parsed.search + parsed.hash).replace(/\/$/, "");
}

/** Typed visits count double, like in Chromium's omnibox; a site last seen a month ago weighs half. */
function popularity(row: HistoryRow, now: number): number {
  const daysSinceVisit = Math.max(0, (now - row.last_visit_ms) / DAY_MS);
  return (Math.log2(1 + row.visit_count) + 2 * Math.log2(1 + row.typed_count)) / (1 + daysSinceVisit / 30);
}

function matchLevel(query: string, row: HistoryRow): number {
  const address = withoutScheme(row.url);
  const title = row.title.toLowerCase();
  const contains = (term: string) => address.includes(term) || title.includes(term);

  const terms = query.split(/\s+/);
  if (terms.length > 1) return terms.every(contains) ? SUBSTRING_MATCH : 0;
  if (address.startsWith(query)) return ADDRESS_PREFIX_MATCH;
  const host = address.split(/[/:?#]/)[0];
  const words = [...host.split("."), ...title.split(/[^\p{L}\p{N}]+/u)];
  if (words.some((word) => word.startsWith(query))) return WORD_PREFIX_MATCH;
  return contains(query) ? SUBSTRING_MATCH : 0;
}

/** Address the user probably typed directly, or undefined if it reads like a search query. */
export function asUrl(query: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(query)) return query;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?([/?#]\S*)?$/i.test(query)) return `http://${query}`;
  if (FILE_NAME.test(query)) return undefined;
  if (/^[^\s/.?#]+(\.[^\s/.?#]+)*\.\p{L}{2,}(:\d+)?([/?#]\S*)?$/u.test(query)) return `https://${query}`;
  return undefined;
}

/** Adds a home page per host with the host's total visits, so a prefix lands on the site and not on its busiest page. */
function withHomePages(rows: HistoryRow[]): HistoryRow[] {
  const homePages = new Map<string, HistoryRow>();
  for (const row of rows) {
    const parsed = parseUrl(row.url);
    if (!parsed || !/^https?:$/.test(parsed.protocol)) continue;
    const host = parsed.host.replace(/^www\./, "");
    const homePage = homePages.get(host) ?? {
      url: `${parsed.protocol}//${parsed.host}/`,
      title: "",
      visit_count: 0,
      typed_count: 0,
      last_visit_ms: 0,
    };
    homePage.visit_count += row.visit_count;
    homePage.typed_count += row.typed_count;
    homePage.last_visit_ms = Math.max(homePage.last_visit_ms, row.last_visit_ms);
    if (parsed.pathname === "/" && !parsed.search && !parsed.hash) {
      homePage.url = row.url;
      homePage.title = row.title;
    }
    homePages.set(host, homePage);
  }
  const homePageUrls = new Set([...homePages.values()].map((homePage) => homePage.url));
  return [...homePages.values(), ...rows.filter((row) => !homePageUrls.has(row.url))];
}

function rank(query: string, rows: HistoryRow[], now: number): RankedRow[] {
  const lowerCaseQuery = query.toLowerCase();
  return withHomePages(rows)
    .map((row) => {
      const match = query ? matchLevel(lowerCaseQuery, row) : SUBSTRING_MATCH;
      const address = withoutScheme(row.url);
      const suggestion: Suggestion = { kind: "history", url: row.url, title: row.title || address, subtitle: address };
      return { suggestion, match, score: match + 10 * popularity(row, now) };
    })
    .filter(({ match }) => match > 0)
    .sort((a, b) => b.score - a.score);
}

/** Best guess first, so that a single Enter does the right thing. */
export function suggest(query: string, rows: HistoryRow[], searchUrlTemplate: string, now = Date.now()): Suggestion[] {
  const trimmedQuery = query.trim();
  const ranked = rank(trimmedQuery, rows, now).slice(0, MAX_HISTORY_SUGGESTIONS);
  const history = ranked.map(({ suggestion }) => suggestion);
  if (!trimmedQuery) return history;

  const typedUrl = asUrl(trimmedQuery);
  const isInHistory = history.some(({ url }) => typedUrl && pageKey(url) === pageKey(typedUrl));
  const typed: Suggestion[] = [
    ...(typedUrl && !isInHistory
      ? [{ kind: "url" as const, url: typedUrl, title: typedUrl, subtitle: "Open address" }]
      : []),
    {
      kind: "search",
      url: searchUrlTemplate.replace(/{{query}}/g, encodeURIComponent(trimmedQuery)),
      title: trimmedQuery,
      subtitle: "Search",
    },
  ];
  const startsWithStrongMatch = ranked.length > 0 && ranked[0].match >= WORD_PREFIX_MATCH;
  return startsWithStrongMatch ? [history[0], ...typed, ...history.slice(1)] : [...typed, ...history];
}

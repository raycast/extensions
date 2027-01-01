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

// Far above any popularity, so a complete address wins over its busier subpages.
const EXACT_ADDRESS_MATCH = 1000;
const ADDRESS_PREFIX_MATCH = 100;
// Start of any host label or title word: "gm" -> "Gmail".
const WORD_PREFIX_MATCH = 40;
const SUBSTRING_MATCH = 10;

const DAY_MS = 86_400_000;

const MAX_RANKED_ROWS = 500;
const MAX_HISTORY_SUGGESTIONS = 30;

// Names like "node.js" read as addresses, but these are not top-level domains (unlike .py, .md or .sh).
const FILE_NAME =
  /^[^\s/:?#]+\.(js|jsx|mjs|cjs|ts|tsx|json|html|css|scss|php|cpp|java|sql|xml|yml|yaml|toml|csv|txt|log|pdf|png|jpg|exe)$/i;

const withoutScheme = (url: string) => url.replace(/^[a-z]+:\/\/(www\.)?/i, "");

/** Case matters in a path but not in a host, and history has hosts in lower case. */
const withLowerCaseHost = (address: string) => address.replace(/^[^/?#]*/, (host) => host.toLowerCase());

/** Typed visits count double, like in Chromium's omnibox; a site last seen a month ago weighs half. */
function popularity(row: HistoryRow, now: number): number {
  const daysSinceVisit = Math.max(0, (now - row.last_visit_ms) / DAY_MS);
  return (Math.log2(1 + row.visit_count) + 2 * Math.log2(1 + row.typed_count)) / (1 + daysSinceVisit / 30);
}

function matchLevel(query: string, row: HistoryRow): number {
  const address = withoutScheme(row.url);
  const typedAddress = withLowerCaseHost(query);
  if (address.replace(/\/$/, "") === typedAddress.replace(/\/$/, "")) return EXACT_ADDRESS_MATCH;
  if (address.startsWith(typedAddress)) return ADDRESS_PREFIX_MATCH;

  const lowerCaseAddress = address.toLowerCase();
  const title = row.title.toLowerCase();
  const contains = (term: string) => lowerCaseAddress.includes(term) || title.includes(term);

  const terms = query.toLowerCase().split(/\s+/);
  if (terms.length > 1) return terms.every(contains) ? SUBSTRING_MATCH : 0;
  const host = lowerCaseAddress.split(/[/:?#]/)[0];
  const words = [...host.split("."), ...title.split(/[^\p{L}\p{N}]+/u)];
  if (words.some((word) => word.startsWith(terms[0]))) return WORD_PREFIX_MATCH;
  return contains(terms[0]) ? SUBSTRING_MATCH : 0;
}

/** Address the user probably typed directly, or undefined if it reads like a search query. */
export function asUrl(query: string): string | undefined {
  if (/^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(query)) return query;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[[\da-f:.]+\])(:\d+)?([/?#]\S*)?$/i.test(query)) return `http://${query}`;
  if (FILE_NAME.test(query)) return undefined;
  if (/^[^\s/.?#]+(\.[^\s/.?#]+)*\.(\p{L}{2,}|xn--[a-z\d-]+)(:\d+)?([/?#]\S*)?$/iu.test(query))
    return `https://${query}`;
  // Hosts of a private network, like "build:8" or "node1.k8s:8080".
  if (/^[a-z][\w-]*(\.[\w-]+)*:\d{1,5}([/?#]\S*)?$/i.test(query)) return `http://${query}`;
  return undefined;
}

/** Adds a home page per host with the host's total visits, so a prefix lands on the site and not on its busiest page. */
function withHomePages(rows: HistoryRow[]): HistoryRow[] {
  const homePages = new Map<string, HistoryRow>();
  for (const row of rows) {
    const parsed = URL.parse(row.url);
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

/** Strong matches come before the web search, so they also come before all weaker ones. */
const isStrong = ({ match }: RankedRow) => match >= WORD_PREFIX_MATCH;

/** The most visited rows that have every word in the title or address; the exact order is decided by the ranking. */
function findCandidates(query: string, rowsByVisits: HistoryRow[]): HistoryRow[] {
  const terms = query.toLowerCase().split(/\s+/);
  const candidates: HistoryRow[] = [];
  for (const row of rowsByVisits) {
    const url = row.url.toLowerCase();
    const title = row.title.toLowerCase();
    if (terms.every((term) => url.includes(term) || title.includes(term))) candidates.push(row);
    if (candidates.length === MAX_RANKED_ROWS) break;
  }
  return candidates;
}

function rank(query: string, rowsByVisits: HistoryRow[], now: number): RankedRow[] {
  return withHomePages(findCandidates(query, rowsByVisits))
    .map((row) => {
      const match = query ? matchLevel(query, row) : SUBSTRING_MATCH;
      const address = withoutScheme(row.url);
      const suggestion: Suggestion = { kind: "history", url: row.url, title: row.title || address, subtitle: address };
      return { suggestion, match, score: match + 10 * popularity(row, now) };
    })
    .filter(({ match }) => match > 0)
    .sort((a, b) => Number(isStrong(b)) - Number(isStrong(a)) || b.score - a.score);
}

/** Best guess first, so that a single Enter does the right thing. Expects the most visited rows first. */
export function suggest(
  query: string,
  rowsByVisits: HistoryRow[],
  searchUrlTemplate: string,
  now = Date.now(),
): Suggestion[] {
  const trimmedQuery = query.trim();
  const ranked = rank(trimmedQuery, rowsByVisits, now).slice(0, MAX_HISTORY_SUGGESTIONS);
  const history = ranked.map(({ suggestion }) => suggestion);
  if (!trimmedQuery) return history;

  const search: Suggestion = {
    kind: "search",
    url: searchUrlTemplate.replace(/{{query}}/g, encodeURIComponent(trimmedQuery)),
    title: trimmedQuery,
    subtitle: "Search",
  };
  const typedUrl = asUrl(trimmedQuery);
  if (typedUrl) {
    const typedHref = URL.parse(typedUrl)?.href;
    const visited = history.find(({ url }) => typedHref && URL.parse(url)?.href === typedHref);
    const typed: Suggestion = { kind: "url", url: typedUrl, title: typedUrl, subtitle: "Open address" };
    return [visited ?? typed, search, ...history.filter((suggestion) => suggestion !== visited)];
  }
  const startsWithStrongMatch = ranked.length > 0 && isStrong(ranked[0]);
  return startsWithStrongMatch ? [history[0], search, ...history.slice(1)] : [search, ...history];
}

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

/** A history row with everything that does not depend on the query, computed once per launch. */
export type HistoryPage = {
  url: string;
  title: string;
  address: string;
  lowerCaseAddress: string;
  lowerCaseTitle: string;
  /** Host labels and title words, each after a space. */
  words: string;
  popularity: number;
};

type RankedPage = { page: HistoryPage; match: number; score: number };

// Far above any popularity, so a complete address wins over its busier subpages.
const EXACT_ADDRESS_MATCH = 1000;
const ADDRESS_PREFIX_MATCH = 100;
// Start of any host label or title word: "gm" -> "Gmail".
const WORD_PREFIX_MATCH = 40;
const SUBSTRING_MATCH = 10;

const DAY_MS = 86_400_000;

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

/** How well a page matches the query, 0 if it does not. */
function createMatcher(query: string): (page: HistoryPage) => number {
  if (!query) return () => SUBSTRING_MATCH;
  const typedAddress = withLowerCaseHost(query);
  const typedAddressWithoutSlash = typedAddress.replace(/\/$/, "");
  const terms = query.toLowerCase().split(/\s+/);
  const wordPrefix = ` ${terms[0]}`;

  return ({ address, lowerCaseAddress, lowerCaseTitle, words }) => {
    if (!terms.every((term) => lowerCaseAddress.includes(term) || lowerCaseTitle.includes(term))) return 0;
    if (address.replace(/\/$/, "") === typedAddressWithoutSlash) return EXACT_ADDRESS_MATCH;
    if (address.startsWith(typedAddress)) return ADDRESS_PREFIX_MATCH;
    return terms.length === 1 && words.includes(wordPrefix) ? WORD_PREFIX_MATCH : SUBSTRING_MATCH;
  };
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

/** A home page per host with the host's total visits, so a prefix lands on the site and not on its busiest page. */
function homePagesOf(rows: HistoryRow[]): HistoryRow[] {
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
  return [...homePages.values()];
}

function preparePage(row: HistoryRow, now: number, searchableTitle = row.title): HistoryPage {
  const address = withoutScheme(row.url);
  const lowerCaseAddress = address.toLowerCase();
  const lowerCaseTitle = searchableTitle.toLowerCase();
  const hostLabels = lowerCaseAddress.split(/[/:?#]/)[0].replaceAll(".", " ");
  const titleWords = lowerCaseTitle.replace(/[^\p{L}\p{N}]+/gu, " ");
  return {
    url: row.url,
    title: row.title,
    address,
    lowerCaseAddress,
    lowerCaseTitle,
    words: ` ${hostLabels} ${titleWords}`,
    popularity: popularity(row, now),
  };
}

/** The most popular pages first, which keeps the ranking of each query short. */
export function prepareHistory(rows: HistoryRow[], now = Date.now()): HistoryPage[] {
  // The visits of a whole site count only when its address matches, not a word in the title of its home page.
  const homePages = homePagesOf(rows).map((homePage) => preparePage(homePage, now, ""));
  return [...homePages, ...rows.map((row) => preparePage(row, now))].sort((a, b) => b.popularity - a.popularity);
}

/** Strong matches come before the web search, so they also come before all weaker ones. */
const isStrong = ({ match }: RankedPage) => match >= WORD_PREFIX_MATCH;

/** Equal matches are already in order, so only the first ones of each match level can make it into the list. */
function rank(query: string, pages: HistoryPage[]): RankedPage[] {
  const matchOf = createMatcher(query);
  const urlsByMatch = new Map<number, Set<string>>();
  const ranked: RankedPage[] = [];
  for (const page of pages) {
    const match = matchOf(page);
    const urls = urlsByMatch.get(match) ?? new Set();
    // A visited home page is there twice: with the visits of the whole site and with its own.
    if (match === 0 || urls.size === MAX_HISTORY_SUGGESTIONS || urls.has(page.url)) continue;
    urlsByMatch.set(match, urls.add(page.url));
    ranked.push({ page, match, score: match + 10 * page.popularity });
  }
  ranked.sort((a, b) => Number(isStrong(b)) - Number(isStrong(a)) || b.score - a.score);
  // The two can also match differently: one by its address, the other by its title.
  const seenUrls = new Set<string>();
  return ranked
    .filter(({ page: { url } }) => !seenUrls.has(url) && seenUrls.add(url))
    .slice(0, MAX_HISTORY_SUGGESTIONS);
}

/** Best guess first, so that a single Enter does the right thing. */
export function suggest(query: string, pages: HistoryPage[], searchUrlTemplate: string): Suggestion[] {
  const trimmedQuery = query.trim();
  const ranked = rank(trimmedQuery, pages);
  const history = ranked.map(({ page: { url, title, address } }): Suggestion => {
    return { kind: "history", url, title: title || address, subtitle: address };
  });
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

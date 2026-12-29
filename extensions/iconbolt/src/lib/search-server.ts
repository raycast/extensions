// A copy of shared/search.ts in the iconbolt repository, so that the extension
// finds what the website does. Change both together.

/** Results per page, on the search page and in the public search API. */
export const searchLimit = 96;
interface SearchOptions {
  host: string;
  key: string;
  query: string;
  offset?: number;
  style?: string;
  iconset?: string;
  signal?: AbortSignal;
}
interface SearchResult {
  hits: { name: string; iconset: string }[];
  estimatedTotalHits: number;
}
/**
 * Queries the icons index. The site calls Meilisearch from the browser and
 * the public API through a Netlify function; both go through here so they
 * rank, filter and page identically.
 *
 * One word is looked up in icon names, as "tab" would otherwise find the whole
 * Tabler set. Only when that fills no page are sets and styles searched too,
 * which is how "tabler" finds its set. Of several words each has to match
 * something, so "arrow left" is not all arrows; when nothing matches them all,
 * words are dropped from the end ("red calendar hearts"). Most words are in
 * few names, so the narrow and the wide search go out together: asking for the
 * second only when needed doubled the wait.
 *
 * "Icon" at the end is dropped, as "heart icon" means every heart and few names
 * say "icon". Only sets are called "… Icons": "simple icons" finds that set.
 *
 * The suggestions' counts follow the same rules (src/lib/result-counts.ts).
 *
 * Throws when the search fails.
 */
export async function searchIcons({
  host,
  key,
  query,
  offset = 0,
  style,
  iconset,
  signal,
}: SearchOptions): Promise<SearchResult> {
  const filter = [style && `style = ${JSON.stringify(style)}`, iconset && `iconset = ${JSON.stringify(iconset)}`]
    .filter(Boolean)
    .join(" AND ");
  const words = query.trim().replace(/(?<=\S)[\s_-]+icons?$/i, "");
  const oneWord = !/[\s_-]/.test(words);
  const maybeSet = !iconset && /[\s_-]icons$/i.test(query.trim());
  const response = await fetch(`${host.replace(/\/$/, "")}/multi-search`, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      queries: [
        oneWord ? { attributesToSearchOn: ["name"] } : { matchingStrategy: "all" },
        { matchingStrategy: "last" },
        ...(maybeSet
          ? [
              {
                q: query,
                matchingStrategy: "all",
                attributesToSearchOn: ["iconset"],
              },
            ]
          : []),
      ].map((matching) => ({
        indexUid: "icons",
        q: words,
        ...matching,
        attributesToRetrieve: ["name", "iconset"],
        limit: searchLimit,
        offset,
        ...(filter ? { filter } : {}),
      })),
    }),
  });
  if (!response.ok) throw new Error("Search is temporarily unavailable. Please try again.");
  const { results } = (await response.json()) as { results: SearchResult[] };
  const [narrow, wide, set] = results;
  if (set?.estimatedTotalHits) return set;
  // The total is for the whole query, so every page makes the same choice.
  // Within one set, its own name would match every icon.
  const enough = oneWord && !iconset ? searchLimit : 1;
  return narrow.estimatedTotalHits < enough ? wide : narrow;
}

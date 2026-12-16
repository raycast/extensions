// Keep the browser and Raycast clients independent of Zod. Older Workers may omit scores/captions.
export const SEARCH_MODES = ["semantic", "lexical-fallback", "default"] as const;
export type SearchMode = (typeof SEARCH_MODES)[number];

export interface DisplayItem {
  id: string;
  text: string;
  category: string;
  category_label?: string;
  meme?: string;
  tags: string[];
  caption: string;
  score?: number;
}

export const isSearchMode = (v: unknown): v is SearchMode => SEARCH_MODES.some((mode) => mode === v);
const isLine = (v: unknown): v is string => typeof v === "string" && !!v.trim() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(v);

/** Treat a broken response differently from a successful search with no hits. */
export function parseDisplayItems(results: unknown): DisplayItem[] {
  if (!Array.isArray(results)) throw new Error("Invalid search response");
  const items: DisplayItem[] = [];
  for (const row of results) {
    if (!isLine(row?.id) || !isLine(row.text)) continue;
    items.push({
      id: row.id,
      text: row.text,
      category: isLine(row.category) ? row.category : "",
      ...(isLine(row.category_label) && { category_label: row.category_label }),
      ...(isLine(row.meme) && { meme: row.meme }),
      tags: Array.isArray(row.tags) ? row.tags.filter(isLine) : [],
      caption: isLine(row.caption) ? row.caption : "",
      score: Number.isFinite(row.score) ? row.score : undefined,
    });
  }
  if (results.length && !items.length) throw new Error("No valid entries in search response");
  return items;
}

interface SearchOptions {
  locale?: string;
  home?: boolean;
  baseUrl?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  doNotTrack?: boolean;
}

export async function requestSearch(
  query: string,
  lang: string,
  limit: number,
  { baseUrl = "", signal, fetchImpl = fetch, doNotTrack = false, locale, home }: SearchOptions,
) {
  const params = new URLSearchParams({ q: query, limit: String(limit), lang });
  if (locale !== undefined) {
    params.set("display", "localized");
    if (locale) params.set("locale", locale);
    if (home && !query) params.set("home", "1");
  }
  const res = await fetchImpl(`${baseUrl}/v1/search?${params}`, {
    signal,
    redirect: "error",
    headers: doNotTrack ? { DNT: "1" } : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const {
    results,
    mode: bodyMode,
    display_lang,
  } = (await res.json()) as {
    results?: unknown;
    mode?: unknown;
    display_lang?: unknown;
  };
  const header = res.headers.get("X-Kaori-Mode");
  const mode = header ?? bodyMode ?? (query ? "semantic" : "default");
  if (!isSearchMode(mode)) throw new Error("Invalid search mode");
  const items = parseDisplayItems(results);
  const cacheable =
    mode !== "lexical-fallback" && !res.headers.get("Cache-Control")?.toLowerCase().includes("no-store");
  return { mode, items, cacheable, displayLang: isLine(display_lang) ? display_lang : undefined };
}

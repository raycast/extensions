import * as fs from "node:fs/promises";
import path from "node:path";
import { environment } from "@raycast/api";
import type {
  BlockEntry,
  BlockSearchResponse,
  Palette,
  PalettesResponse,
  PopularBlock,
  PopularBlocksResponse,
} from "../types";
import { findMatchingBlocks, normalizeQuery } from "./blocks";
import { getColorForQuery, type PaletteColor } from "./colors";

export const API_BASE_URL = "https://www.blockpalettes.com/api";

/** Number of palettes shown per page in the grid. */
export const PAGE_SIZE = 24;

/** How many different blocks a single search query may be expanded into. */
const MAX_FILTER_BLOCKS = 6;

/** Only the best-ranked candidates get a palette count lookup before picking the filter blocks. */
const MAX_COUNTED_CANDIDATES = 12;

export type SortOption = "recent" | "popular" | "trending" | "oldest";

export const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: "recent", label: "Most Recent" },
  { value: "popular", label: "Most Popular" },
  { value: "trending", label: "Trending" },
  { value: "oldest", label: "Oldest" },
];

export function isSortOption(value: unknown): value is SortOption {
  return SORT_OPTIONS.some((option) => option.value === value);
}

const REQUEST_TIMEOUT_MS = 15000;

async function fetchJson<T>(url: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (error) {
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
      throw new Error("The Block Palettes API took too long to respond.");
    }
    throw new Error("Couldn't reach the Block Palettes API. Check your internet connection.");
  }
  if (!response.ok) {
    throw new Error(`Block Palettes API request failed with status ${response.status}`);
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error("Unexpected response from the Block Palettes API");
  }
}

export type FetchPalettesOptions = {
  sort: SortOption;
  page: number;
  limit: number;
  blocks?: string[];
  color?: PaletteColor | null;
};

export async function fetchPalettes({
  sort,
  page,
  limit,
  blocks,
  color,
}: FetchPalettesOptions): Promise<PalettesResponse> {
  const params = new URLSearchParams({ sort, page: String(page), limit: String(limit) });
  if (color) {
    params.set("color", color);
  } else if (blocks && blocks.length > 0) {
    params.set("blocks", blocks.join(","));
  }
  const data = await fetchJson<PalettesResponse>(`${API_BASE_URL}/palettes/all_palettes.php?${params.toString()}`);
  if (data.success && Array.isArray(data.palettes)) {
    return data;
  }
  // Pages past the end of the result set come back as { success: false, message: "No palettes found!" }.
  if (!data.success && !data.palettes && /no palettes found/i.test(data.message ?? "")) {
    return { success: false, total_results: 0, current_page: page, total_pages: 0, palettes: [] };
  }
  throw new Error(data.message || "Unexpected response from the Block Palettes API");
}

/** Palettes requested per block when a multi-block search is merged. */
const BLOCK_PAGE_SIZE = PAGE_SIZE;

export type BlockCursor = {
  block: string;
  /** Page of this block's own result list to request next. */
  nextPage: number;
  done: boolean;
  /** Palettes fetched from this block that have not been returned yet. */
  buffer: Palette[];
};

/**
 * Position in the feed, returned with every page and passed back to load the next one.
 *
 * A merged multi-block search keeps a cursor per block so its ranking stays correct across pages, and
 * `seen` remembers the palette ids already returned so pages never repeat one.
 */
export type FeedCursor = {
  /** Pages consumed so far by single-block, color and trending feeds. */
  page: number;
  /** Palette ids that have already been returned. */
  seen: number[];
  /** Per-block state of a merged multi-block search. */
  blocks?: BlockCursor[];
};

export type FeedPage = {
  data: Palette[];
  hasMore: boolean;
  /** Pass back into the next `fetchFeedPage` call to continue where this page left off. */
  cursor: FeedCursor;
};

export type FeedOptions = {
  sort: SortOption;
  /** Resolved block filter. Empty means "all palettes". */
  blocks: string[];
  /** Color filter from the site ("purple", "blue", ...). Takes precedence over `blocks`. */
  color?: PaletteColor | null;
  limit?: number;
};

/** Orders palettes the same way the API orders a single-block response for the given sort. */
function paletteComparator(sort: SortOption): (a: Palette, b: Palette) => number {
  switch (sort) {
    case "recent":
      return (a, b) => b.date.localeCompare(a.date) || b.id - a.id;
    case "oldest":
      return (a, b) => a.date.localeCompare(b.date) || a.id - b.id;
    case "popular":
      return (a, b) => b.likes - a.likes || b.date.localeCompare(a.date) || b.id - a.id;
    default:
      return () => 0;
  }
}

/**
 * Loads one page of the feed and the cursor for the next one.
 *
 * With no block filter, a single block, or a color filter this is one API request. A query that maps to
 * several blocks ("cherry" -> cherry_planks, cherry_log, ...) is split into one request per block,
 * because the API only supports AND-combining block filters.
 *
 * The function is pure with respect to `cursor`: the input is never modified, so if a request fails the
 * same cursor can be passed again to retry the page.
 */
export async function fetchFeedPage(
  { sort, blocks, color = null, limit = PAGE_SIZE }: FeedOptions,
  cursor?: FeedCursor,
): Promise<FeedPage> {
  if (color || blocks.length <= 1) {
    return fetchSinglePage(sort, blocks, color, limit, cursor);
  }
  if (sort === "trending") {
    return fetchTrendingPage(blocks, limit, cursor);
  }
  return fetchMergedPage(sort, blocks, limit, cursor);
}

async function fetchSinglePage(
  sort: SortOption,
  blocks: string[],
  color: PaletteColor | null,
  limit: number,
  cursor?: FeedCursor,
): Promise<FeedPage> {
  const page = (cursor?.page ?? 0) + 1;
  const data = await fetchPalettes({ sort, page, limit, blocks: color ? [] : blocks, color });
  const seen = new Set(cursor?.seen ?? []);
  const palettes: Palette[] = [];
  for (const palette of data.palettes) {
    if (!seen.has(palette.id)) {
      seen.add(palette.id);
      palettes.push(palette);
    }
  }
  return {
    data: palettes,
    hasMore: data.palettes.length > 0 && page < data.total_pages,
    cursor: { page, seen: [...seen] },
  };
}

/**
 * Merges a multi-block search into one ranked list.
 *
 * Every block has its own cursor and buffer, and each page takes the best remaining palette across the
 * buffers, refilling a buffer only when it runs dry. That way a page holds the highest-ranked unique
 * palettes regardless of which block they come from. All positions live in the returned cursor, so a
 * failed request leaves the input cursor untouched and the page can simply be retried.
 */
async function fetchMergedPage(
  sort: SortOption,
  blocks: string[],
  limit: number,
  cursor?: FeedCursor,
): Promise<FeedPage> {
  const cursors: BlockCursor[] =
    cursor?.blocks?.length === blocks.length
      ? cursor.blocks.map((blockCursor) => ({ ...blockCursor, buffer: [...blockCursor.buffer] }))
      : blocks.map((block) => ({ block, nextPage: 1, done: false, buffer: [] }));
  const compare = paletteComparator(sort);
  const seen = new Set(cursor?.seen ?? []);
  const palettes: Palette[] = [];

  const refill = async (blockCursor: BlockCursor) => {
    const page = blockCursor.nextPage;
    const data = await fetchPalettes({ sort, page, limit: BLOCK_PAGE_SIZE, blocks: [blockCursor.block] });
    blockCursor.buffer.push(...data.palettes);
    blockCursor.nextPage = page + 1;
    blockCursor.done = data.palettes.length === 0 || blockCursor.nextPage > data.total_pages;
  };

  while (palettes.length < limit) {
    // Refill any buffer that ran dry. A failed request rejects the whole page so it can be retried.
    await Promise.all(
      cursors
        .filter((blockCursor) => !blockCursor.done && blockCursor.buffer.length === 0)
        .map((blockCursor) => refill(blockCursor)),
    );

    let best: BlockCursor | undefined;
    for (const blockCursor of cursors) {
      const candidate = blockCursor.buffer[0];
      if (!candidate) {
        continue;
      }
      if (!best || compare(candidate, best.buffer[0]) < 0) {
        best = blockCursor;
      }
    }
    if (!best) {
      break;
    }

    const palette = best.buffer.shift();
    if (!palette || seen.has(palette.id)) {
      continue;
    }
    seen.add(palette.id);
    palettes.push(palette);
  }

  return {
    data: palettes,
    hasMore: cursors.some(
      (blockCursor) => !blockCursor.done || blockCursor.buffer.some((palette) => !seen.has(palette.id)),
    ),
    cursor: { page: 0, seen: [...seen], blocks: cursors },
  };
}

/**
 * Trending has no numeric rank to merge on, so each block's own order is kept and the lists are
 * interleaved. A failed block request fails the page instead of dropping that block's palettes.
 */
async function fetchTrendingPage(blocks: string[], limit: number, cursor?: FeedCursor): Promise<FeedPage> {
  const page = (cursor?.page ?? 0) + 1;
  const perBlockLimit = Math.max(1, Math.ceil(limit / blocks.length));
  const pages = await Promise.all(
    blocks.map((block) => fetchPalettes({ sort: "trending", page, limit: perBlockLimit, blocks: [block] })),
  );

  const seen = new Set(cursor?.seen ?? []);
  const palettes: Palette[] = [];
  const longest = pages.reduce((length, data) => Math.max(length, data.palettes.length), 0);
  for (let index = 0; index < longest && palettes.length < limit; index++) {
    for (const data of pages) {
      const palette = data.palettes[index];
      if (palette && !seen.has(palette.id)) {
        seen.add(palette.id);
        palettes.push(palette);
        if (palettes.length === limit) {
          break;
        }
      }
    }
  }

  return {
    data: palettes,
    hasMore: pages.some((data) => data.palettes.length > 0 && page * perBlockLimit < data.total_results),
    cursor: { page, seen: [...seen] },
  };
}

export type BlockCatalog = {
  blocks: BlockEntry[];
  names: string[];
  /** Number of palettes using each block, for the most popular blocks. */
  popularity: Map<string, number>;
};

type CachedCatalog = {
  fetchedAt: number;
  blocks: BlockEntry[];
  popular: PopularBlock[];
};

const CATALOG_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const catalogCachePath = () => path.join(environment.supportPath, "block-catalog.json");

let catalogPromise: Promise<BlockCatalog> | null = null;

/** Loads (and caches on disk) the list of blocks supported by Block Palettes. */
export function getBlockCatalog(): Promise<BlockCatalog> {
  if (!catalogPromise) {
    catalogPromise = loadBlockCatalog().catch((error) => {
      catalogPromise = null;
      throw error;
    });
  }
  return catalogPromise;
}

function toBlockCatalog(cached: CachedCatalog): BlockCatalog {
  return {
    blocks: cached.blocks,
    names: cached.blocks.map((block) => block.name),
    popularity: new Map(cached.popular.map((entry) => [entry.block, entry.count])),
  };
}

async function readCatalogCache(): Promise<CachedCatalog | null> {
  try {
    const raw = await fs.readFile(catalogCachePath(), "utf8");
    const parsed = JSON.parse(raw) as CachedCatalog;
    if (Array.isArray(parsed.blocks) && Array.isArray(parsed.popular) && typeof parsed.fetchedAt === "number") {
      return parsed;
    }
  } catch {
    // No cache yet, or it is unreadable.
  }
  return null;
}

async function loadBlockCatalog(): Promise<BlockCatalog> {
  const cached = await readCatalogCache();
  if (cached && Date.now() - cached.fetchedAt < CATALOG_MAX_AGE_MS) {
    return toBlockCatalog(cached);
  }

  try {
    const [blocks, popular] = await Promise.all([fetchAllBlocks(), fetchPopularBlocks().catch(() => [])]);
    const fresh: CachedCatalog = { fetchedAt: Date.now(), blocks, popular };
    try {
      await fs.mkdir(environment.supportPath, { recursive: true });
      await fs.writeFile(catalogCachePath(), JSON.stringify(fresh));
    } catch {
      // Caching is best-effort only.
    }
    return toBlockCatalog(fresh);
  } catch (error) {
    if (cached) {
      // Offline with an outdated cache is still better than no block list at all.
      return toBlockCatalog(cached);
    }
    throw error;
  }
}

async function fetchAllBlocks(): Promise<BlockEntry[]> {
  const data = await fetchJson<BlockEntry[]>(`${API_BASE_URL}/blocks/all_blocks.php`);
  if (!Array.isArray(data)) {
    throw new Error("Unexpected block list response from the Block Palettes API");
  }
  return data.filter((block) => typeof block?.name === "string" && block.name.length > 0);
}

async function fetchPopularBlocks(): Promise<PopularBlock[]> {
  const data = await fetchJson<PopularBlocksResponse>(`${API_BASE_URL}/palettes/popular-blocks.php`);
  if (!data.success || !Array.isArray(data.blocks)) {
    return [];
  }
  return data.blocks.filter((entry) => typeof entry?.block === "string" && typeof entry.count === "number");
}

const blockUsageCache = new Map<string, Promise<number>>();

/** Number of palettes that use the given block. Cached in memory for the session. */
function getBlockUsageCount(block: string): Promise<number> {
  const cached = blockUsageCache.get(block);
  if (cached) {
    return cached;
  }
  const pending = fetchPalettes({ sort: "recent", page: 1, limit: 1, blocks: [block] })
    .then((data) => data.total_results)
    .catch((error) => {
      blockUsageCache.delete(block);
      console.error(`Failed to count palettes for block "${block}"`, error);
      return 0;
    });
  blockUsageCache.set(block, pending);
  return pending;
}

/** Orders candidate blocks by how many palettes use them and keeps the most common ones. */
async function pickMostUsedBlocks(candidates: string[], limit: number): Promise<string[]> {
  if (candidates.length <= limit) {
    return candidates;
  }
  const counted = await Promise.all(
    candidates.map(async (block, index) => ({ block, index, count: await getBlockUsageCount(block) })),
  );
  counted.sort((a, b) => b.count - a.count || a.index - b.index);
  return counted.slice(0, limit).map((entry) => entry.block);
}

/**
 * Turns a search query into the list of blocks whose palettes should be fetched.
 *
 * An exact multi-word block name ("stone bricks") filters to just that block. Broader queries ("cherry",
 * "planks", "stone") expand to the most used matching blocks. If the block catalog cannot be loaded, the
 * website's own block search endpoint is used as a fallback.
 */
export async function resolveBlocksForQuery(query: string, limit = MAX_FILTER_BLOCKS): Promise<string[]> {
  if (getColorForQuery(query)) {
    // Color queries are filtered by the API's `color` parameter instead of by blocks.
    return [];
  }
  try {
    const catalog = await getBlockCatalog();
    const matches = findMatchingBlocks(query, catalog.names, catalog.popularity);
    if (matches.length <= 1) {
      return matches;
    }
    return await pickMostUsedBlocks(matches.slice(0, MAX_COUNTED_CANDIDATES), limit);
  } catch (error) {
    console.error("Block catalog unavailable, falling back to the block search API", error);
    const normalized = normalizeQuery(query);
    if (!normalized) {
      return [];
    }
    const params = new URLSearchParams({ query: normalized });
    const data = await fetchJson<BlockSearchResponse>(`${API_BASE_URL}/palettes/search-block.php?${params.toString()}`);
    if (!data.success || !Array.isArray(data.blocks)) {
      return [];
    }
    return data.blocks.includes(normalized) ? [normalized] : data.blocks.slice(0, limit);
  }
}

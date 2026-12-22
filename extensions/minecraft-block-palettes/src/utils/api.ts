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

export type FeedPage = {
  palettes: Palette[];
  hasMore: boolean;
  totalResults: number;
};

export type FetchFeedPageOptions = {
  sort: SortOption;
  /** Resolved block filter. Empty means "all palettes". */
  blocks: string[];
  /** Color filter from the site ("purple", "blue", ...). Takes precedence over `blocks`. */
  color?: PaletteColor | null;
  page: number;
  limit?: number;
};

/**
 * Loads one page of palettes for the feed.
 *
 * With no block filter, a single block, or a color filter this is a single API request. A query that
 * maps to several blocks ("cherry" -> cherry_planks, cherry_log, ...) is split into one request per
 * block and the results are merged, because the API only supports AND-combining block filters.
 */
export async function fetchFeedPage({
  sort,
  blocks,
  color = null,
  page,
  limit = PAGE_SIZE,
}: FetchFeedPageOptions): Promise<FeedPage> {
  if (color || blocks.length <= 1) {
    const data = await fetchPalettes({ sort, page, limit, blocks: color ? [] : blocks, color });
    return {
      palettes: data.palettes,
      hasMore: data.palettes.length > 0 && page < data.total_pages,
      totalResults: data.total_results,
    };
  }

  const perBlockLimit = Math.max(1, Math.ceil(limit / blocks.length));
  const results = await Promise.allSettled(
    blocks.map((block) => fetchPalettes({ sort, page, limit: perBlockLimit, blocks: [block] })),
  );
  const pages = results
    .filter((result): result is PromiseFulfilledResult<PalettesResponse> => result.status === "fulfilled")
    .map((result) => result.value);

  if (pages.length === 0) {
    const rejection = results.find((result) => result.status === "rejected") as PromiseRejectedResult | undefined;
    throw rejection?.reason instanceof Error ? rejection.reason : new Error("Failed to load palettes");
  }

  return {
    palettes: mergePalettes(
      pages.map((data) => data.palettes),
      sort,
    ).slice(0, limit),
    hasMore: pages.some((data) => data.palettes.length > 0 && page * perBlockLimit < data.total_results),
    totalResults: pages.reduce((total, data) => total + data.total_results, 0),
  };
}

/**
 * Merges palette lists that were fetched separately for different blocks, removing duplicates.
 * Every input list is already ordered by the requested sort, so results can be re-sorted on the fields we have.
 */
export function mergePalettes(lists: Palette[][], sort: SortOption): Palette[] {
  const seen = new Set<number>();
  const merged: Palette[] = [];

  if (sort === "trending") {
    // Trending has no numeric field to sort on; interleave the lists so each one keeps its own ranking.
    const longest = lists.reduce((length, list) => Math.max(length, list.length), 0);
    for (let index = 0; index < longest; index++) {
      for (const list of lists) {
        const palette = list[index];
        if (palette && !seen.has(palette.id)) {
          seen.add(palette.id);
          merged.push(palette);
        }
      }
    }
    return merged;
  }

  for (const list of lists) {
    for (const palette of list) {
      if (!seen.has(palette.id)) {
        seen.add(palette.id);
        merged.push(palette);
      }
    }
  }

  if (sort === "recent") {
    merged.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
  } else if (sort === "oldest") {
    merged.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  } else if (sort === "popular") {
    merged.sort((a, b) => b.likes - a.likes || b.date.localeCompare(a.date));
  }
  return merged;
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

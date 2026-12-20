import type { Image } from "@raycast/api";

import {
  type KindCounts,
  type LibraryFiles,
  countsByKind,
  findAssets,
  forgetFiles,
  libraryFiles,
  placeNames,
  type EarlierAsset,
  earlierAssets,
} from "./api/library";
import { systemLocale } from "./api/locale";
import { type Asset, type DateSpan, dayYearsAgo, formatDate, formatYearsAgo, yearSpan } from "./api/model";
import { type Mark, marks, thumbnailIcon } from "./asset-marks";

/** The most items a widget shows: Raycast leaves out the rest. */
export const WIDGET_ITEMS = 12;

/** One item of a photo card, everything its tile shows, and Photos' id for its click. */
export type PhotoTile = {
  /** The item's UUID: stable, so Raycast keeps the tile's actions across reads. */
  id: string;
  photosId: string;
  title: string;
  subtitle?: string;
  icon: Image.ImageLike;
  tooltip: string;
  accessories: Mark[];
};

type TileWords = Pick<PhotoTile, "title" | "subtitle" | "tooltip">;

/**
 * The items' tiles, each with Photos' own thumbnail or an icon for what it is, and its words from
 * the item and the place Photos names for it. A place is a nicety: without one a tile does without.
 */
async function tilesOf<T extends Asset>(
  assets: T[],
  words: (asset: T, place?: string) => TileWords,
  signal?: AbortSignal,
): Promise<PhotoTile[]> {
  const places = await placeNames(
    assets.map((asset) => asset.uuid),
    signal,
  ).catch(() => new Map<string, string>());
  return assets.map((asset) => ({
    id: asset.uuid,
    photosId: asset.id,
    ...words(asset, places.get(asset.uuid)),
    icon: thumbnailIcon(asset, filesOf(asset)),
    accessories: marks(asset),
  }));
}

/**
 * The newest items Photos shows, as many as a widget holds: when each was taken, as Search Photos
 * says it ("Today, 14:32", "Tuesday", "3 Dec"), and the town and country Photos names for it.
 * Reads the library and nothing else: a widget never opens Photos on its own.
 */
export async function latestTiles(signal?: AbortSignal, now = new Date()): Promise<PhotoTile[]> {
  const [assets, locale] = await Promise.all([findAssets({ limit: WIDGET_ITEMS }, signal), systemLocale()]);
  return tilesOf(
    assets,
    (asset, place) => ({ title: formatDate(asset.date, locale, now), subtitle: place, tooltip: asset.filename }),
    signal,
  );
}

/** How many earlier years On This Day looks back, one span a year: a scanned print can be decades old. */
const MEMORY_YEARS = 100;
/** The same week: this many days either side of the day. */
const WEEK_DAYS = 3;

const everyEarlierYear = (now: Date, days: number) =>
  Array.from({ length: MEMORY_YEARS }, (_, i) => dayYearsAgo(now, i + 1, days));

/** At most `count`, each group's next in turn: every group shows one before any shows two. */
function inTurn<T>(groups: T[][], count: number): T[] {
  const picked: T[] = [];
  for (let round = 0; picked.length < count; round++) {
    const next = groups.filter((group) => round < group.length).map((group) => group[round]);
    if (next.length === 0) break;
    picked.push(...next);
  }
  return picked.slice(0, count);
}

/**
 * On This Day's items, by years ago: this day in earlier years, else the same week, else any taken
 * a year ago or more. As many a year as the card holds, so every year can show.
 */
async function earlierItems(now: Date, signal?: AbortSignal): Promise<EarlierAsset[]> {
  const reads: Partial<DateSpan>[][] = [
    everyEarlierYear(now, 0),
    everyEarlierYear(now, WEEK_DAYS),
    [{ end: dayYearsAgo(now, 1).end }],
  ];
  for (const spans of reads) {
    const assets = await earlierAssets(spans, { now, earlyDays: WEEK_DAYS + 1, perYear: WIDGET_ITEMS }, signal);
    if (assets.length > 0) return assets;
  }
  return [];
}

/**
 * On This Day: the items taken on this day in earlier years; when there are none, in the same week;
 * when there are none either, any taken a year ago or more. Screenshots are left out. Every year
 * shows one before any shows two, last year first; within a year favorites come first, then the
 * day's own order. A tile says how many years ago, and where, or else when.
 */
export async function memoryTiles(signal?: AbortSignal, now = new Date()): Promise<PhotoTile[]> {
  const [assets, locale] = await Promise.all([earlierItems(now, signal), systemLocale()]);
  // In the library's order: fewest years first, each year's in its own order.
  const years = new Map<number, EarlierAsset[]>();
  for (const asset of assets) {
    const group = years.get(asset.years);
    if (group) group.push(asset);
    else years.set(asset.years, [asset]);
  }
  return tilesOf(
    inTurn([...years.values()], WIDGET_ITEMS),
    (asset, place) => {
      const date = formatDate(asset.date, locale, now);
      return {
        title: formatYearsAgo(asset.years, locale),
        subtitle: place ?? date,
        tooltip: `${date} · ${asset.filename}`,
      };
    },
    signal,
  );
}

/**
 * Photos' files for an item, kept between reads; an item that had no thumbnail is looked up again,
 * as Photos may have made it since.
 */
function filesOf(asset: Asset): LibraryFiles {
  const files = libraryFiles(asset);
  if (files.thumbnail) return files;
  forgetFiles([asset]);
  return libraryFiles(asset);
}

/** What Library Stats counts: the items taken in a year by kind, and everything in the library. */
export type YearCounts = KindCounts & { year: number };

/**
 * The counts for `now`'s year, from New Year's midnight where the user is, in one read. Photos,
 * videos and screenshots as Search Photos' filters count them: a screenshot is a photo too, as in Photos.
 */
export async function yearCounts(signal?: AbortSignal, now = new Date()): Promise<YearCounts> {
  const year = now.getFullYear();
  return { year, ...(await countsByKind(yearSpan(year), signal)) };
}

/** One figure of Library Stats, everything its `Widget.Stats.Item` shows. */
export type StatItem = { id: string; title: string; value: string; tooltip: string };

/** The figures, in the order a narrow card pages through them: the year's photos first. */
export function statItems(counts: YearCounts, locale?: string): StatItem[] {
  const number = new Intl.NumberFormat(locale);
  const { year } = counts;
  return [
    {
      id: "photos",
      title: `Photos in ${year}`,
      value: number.format(counts.photos),
      tooltip: `Taken in ${year}, screenshots included, as Photos counts them`,
    },
    { id: "videos", title: `Videos in ${year}`, value: number.format(counts.videos), tooltip: `Taken in ${year}` },
    {
      id: "screenshots",
      title: `Screenshots in ${year}`,
      value: number.format(counts.screenshots),
      tooltip: `Taken in ${year}`,
    },
    {
      id: "library",
      title: "In your library",
      value: number.format(counts.library),
      tooltip: "Every photo and video in your library, as Photos shows them",
    },
  ];
}

/** Library Stats' figures for now, in the user's language. */
export async function libraryStats(signal?: AbortSignal, now = new Date()): Promise<StatItem[]> {
  const [counts, locale] = await Promise.all([yearCounts(signal, now), systemLocale()]);
  return statItems(counts, locale);
}

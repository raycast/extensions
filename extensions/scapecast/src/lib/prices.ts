import { Cache } from "@raycast/api";
import { cachedJson, HOUR, MINUTE, readCachedJson } from "./http";

// https://oldschool.runescape.wiki/w/RuneScape:Real-time_Prices
const PRICES_API = "https://prices.runescape.wiki/api/v1/osrs";
const NATURE_RUNE_ID = 561;

export type Item = {
  id: number;
  name: string;
  examine?: string;
  members: boolean;
  limit?: number;
  highalch?: number;
  lowalch?: number;
  icon: string;
};

// "high" is the instant-buy price and "low" the instant-sell price. Times are unix seconds.
export type LatestPrice = { high: number | null; highTime: number | null; low: number | null; lowTime: number | null };

export type AveragePrice = {
  avgHighPrice: number | null;
  highPriceVolume: number;
  avgLowPrice: number | null;
  lowPriceVolume: number;
};

export type TimeseriesPoint = AveragePrice & { timestamp: number };

export type Timestep = "5m" | "1h" | "6h" | "24h";

const TIMESERIES_TTL: Record<Timestep, number> = {
  "5m": 5 * MINUTE,
  "1h": 30 * MINUTE,
  "6h": 2 * HOUR,
  "24h": 6 * HOUR,
};

// Separate from the main cache so many timeseries lookups can't evict the bulk price data.
const timeseriesCache = new Cache({ namespace: "timeseries", capacity: 5 * 1024 * 1024 });

export function getItems(): Promise<Item[]> {
  return cachedJson("prices:mapping", `${PRICES_API}/mapping`, { ttl: 24 * HOUR });
}

export async function getLatestPrices(force = false): Promise<Record<string, LatestPrice>> {
  const response = await cachedJson<{ data: Record<string, LatestPrice> }>("prices:latest", `${PRICES_API}/latest`, {
    ttl: MINUTE,
    force,
  });
  return response.data;
}

export function cachedLatestPrices(): Record<string, LatestPrice> | undefined {
  return readCachedJson<{ data: Record<string, LatestPrice> }>("prices:latest")?.data;
}

export async function get24hPrices(force = false): Promise<Record<string, AveragePrice>> {
  const response = await cachedJson<{ data: Record<string, AveragePrice> }>("prices:24h", `${PRICES_API}/24h`, {
    ttl: 10 * MINUTE,
    force,
  });
  return response.data;
}

export function cached24hPrices(): Record<string, AveragePrice> | undefined {
  return readCachedJson<{ data: Record<string, AveragePrice> }>("prices:24h")?.data;
}

function timeseriesKey(id: number, timestep: Timestep) {
  return `timeseries:${id}:${timestep}`;
}

export async function getTimeseries(id: number, timestep: Timestep, force = false): Promise<TimeseriesPoint[]> {
  const response = await cachedJson<{ data: TimeseriesPoint[] }>(
    timeseriesKey(id, timestep),
    `${PRICES_API}/timeseries?timestep=${timestep}&id=${id}`,
    { ttl: TIMESERIES_TTL[timestep], cache: timeseriesCache, force },
  );
  return response.data;
}

export function cachedTimeseries(id: number, timestep: Timestep): TimeseriesPoint[] | undefined {
  return readCachedJson<{ data: TimeseriesPoint[] }>(timeseriesKey(id, timestep), timeseriesCache)?.data;
}

export function itemIconUrl(item: Item): string {
  return `https://oldschool.runescape.wiki/images/${encodeURIComponent(item.icon.replace(/ /g, "_"))}`;
}

export function itemWikiUrl(item: Item): string {
  return `https://oldschool.runescape.wiki/w/Special:Lookup?type=item&id=${item.id}`;
}

export function itemPricesUrl(item: Item): string {
  return `https://prices.runescape.wiki/osrs/item/${item.id}`;
}

// The seller pays 2% tax, capped at 5M per item. Items sold for under 50 gp, and the items in the wiki's exemption
// category, pay none.
function geTax(price: number): number {
  return price < 50 ? 0 : Math.min(Math.floor(price * 0.02), 5_000_000);
}

export function marginAfterTax(price: LatestPrice | undefined, taxExempt: boolean): number | null {
  if (price?.high == null || price.low == null) return null;
  return price.high - (taxExempt ? 0 : geTax(price.high)) - price.low;
}

export function getTaxExemptNames(): Promise<string[]> {
  const params = new URLSearchParams({
    action: "query",
    list: "categorymembers",
    cmtitle: "Category:Items_exempt_from_Grand_Exchange_tax",
    cmnamespace: "0",
    cmlimit: "500",
    format: "json",
    formatversion: "2",
  });
  type Response = { error?: { info: string }; query?: { categorymembers?: { title: string }[] } };
  return cachedJson("prices:tax-exempt", `https://oldschool.runescape.wiki/api.php?${params}`, {
    ttl: 24 * HOUR,
    // Page titles sometimes have a disambiguation suffix the item name lacks, e.g. "... teleport (tablet)".
    transform: (raw) => {
      const response = raw as Response;
      if (response.error) throw new Error(response.error.info);
      return (response.query?.categorymembers ?? []).flatMap(({ title }) => [
        title.toLowerCase(),
        title.replace(/ \(.*\)$/, "").toLowerCase(),
      ]);
    },
  });
}

// Potions, jewellery and watering cans share one page across their doses or charges, e.g. "Energy potion(4)".
export function isTaxExempt(item: Item, exemptNames: string[]): boolean {
  return exemptNames.includes(item.name.replace(/\(\d+\)$/, "").toLowerCase());
}

export function highAlchProfit(item: Item, latest: Record<string, LatestPrice>): number | null {
  const buy = latest[item.id]?.high;
  const natureRune = latest[NATURE_RUNE_ID]?.high;
  if (item.highalch == null || buy == null || natureRune == null) return null;
  return item.highalch - buy - natureRune;
}

export function searchItems(items: Item[], query: string, limit = 100): Item[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);

  const score = (name: string) => {
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    if (name.split(/[\s(-]+/).some((part) => part.startsWith(words[0]))) return 2;
    return 3;
  };

  return items
    .filter((item) => words.every((word) => item.name.toLowerCase().includes(word)))
    .map((item) => ({ item, score: score(item.name.toLowerCase()) }))
    .sort((a, b) => a.score - b.score || a.item.name.length - b.item.name.length)
    .slice(0, limit)
    .map(({ item }) => item);
}

export function findItem(items: Item[], query: string): Item | undefined {
  const q = query.trim();
  if (/^\d+$/.test(q)) return items.find((item) => item.id === Number(q));
  return searchItems(items, q, 1)[0];
}

import { Cache } from "@raycast/api";

const PROTOCOLS_URL = "https://api.llama.fi/protocols";
const PROTOCOL_URL = "https://api.llama.fi/protocol";
const CACHE_KEY = "defillama:protocols:v2";
// DefiLlama refreshes its own numbers every few minutes, and TVL is a daily-scale
// metric, so 15 minutes keeps the list fresh without re-downloading 9 MB constantly.
const CACHE_TTL = 15 * 60 * 1000;

const cache = new Cache();

// DefiLlama's `currentChainTvls` carries TVL buckets next to real chain names.
const NON_CHAIN_KEYS = new Set([
  "owntokens",
  "staking",
  "pool2",
  "borrowed",
  "doublecounted",
  "liquidstaking",
  "totalLiquidityUSD".toLowerCase(),
]);

export type Protocol = {
  name: string;
  slug: string;
  tvl: number;
  category: string;
  chains: string[];
  change7d: number | null;
  change1m: number | null;
  mcap: number | null;
  url: string | null;
  twitter: string | null;
  parent: string | null;
  logo: string | null;
};

export type ProtocolDetail = {
  name: string;
  tvl: number;
  mcap: number | null;
  chains: { name: string; tvl: number }[];
  change30d: number | null;
  url: string | null;
  twitter: string | null;
  history: { date: number; value: number }[];
};

type RawProtocol = {
  name?: unknown;
  slug?: unknown;
  tvl?: unknown;
  category?: unknown;
  chains?: unknown;
  change_7d?: unknown;
  change_1m?: unknown;
  mcap?: unknown;
  url?: unknown;
  twitter?: unknown;
  parentProtocol?: unknown;
  logo?: unknown;
};

type CachedPayload = { fetchedAt: number; protocols: Protocol[] };

const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : null;

function toProtocol(raw: RawProtocol): Protocol | null {
  const name = str(raw.name);
  const slug = str(raw.slug);
  const tvl = num(raw.tvl);
  // A protocol without a name, slug or TVL cannot be shown or opened, so drop it
  // instead of rendering an empty row.
  if (!name || !slug || tvl === null) return null;

  return {
    name,
    slug,
    tvl,
    category: str(raw.category) ?? "Uncategorized",
    chains: Array.isArray(raw.chains) ? raw.chains.filter((c): c is string => typeof c === "string") : [],
    change7d: num(raw.change_7d),
    change1m: num(raw.change_1m),
    mcap: num(raw.mcap),
    url: str(raw.url),
    twitter: str(raw.twitter),
    parent: str(raw.parentProtocol),
    logo: str(raw.logo),
  };
}

export async function getProtocols(): Promise<{ protocols: Protocol[]; fetchedAt: number; fromCache: boolean }> {
  const stored = cache.get(CACHE_KEY);
  if (stored) {
    try {
      const payload = JSON.parse(stored) as CachedPayload;
      if (Date.now() - payload.fetchedAt < CACHE_TTL && payload.protocols.length > 0) {
        return { ...payload, fromCache: true };
      }
    } catch {
      // A corrupt entry is not worth reporting — fall through to a fresh fetch.
      cache.remove(CACHE_KEY);
    }
  }

  const response = await fetch(PROTOCOLS_URL);
  if (!response.ok) {
    throw new Error(`DefiLlama returned ${response.status} ${response.statusText}`);
  }

  const raw = (await response.json()) as RawProtocol[];
  const protocols = raw
    .map(toProtocol)
    .filter((p): p is Protocol => p !== null)
    .sort((a, b) => b.tvl - a.tvl);

  const fetchedAt = Date.now();
  if (protocols.length > 0) {
    // Keep only the fields the UI reads: the raw payload is ~9 MB, the trimmed
    // list is roughly a tenth of that and still fits in the disk cache.
    cache.set(CACHE_KEY, JSON.stringify({ fetchedAt, protocols } satisfies CachedPayload));
  }

  return { protocols, fetchedAt, fromCache: false };
}

export async function getProtocolDetail(slug: string): Promise<ProtocolDetail> {
  const response = await fetch(`${PROTOCOL_URL}/${encodeURIComponent(slug)}`);
  if (!response.ok) {
    throw new Error(`DefiLlama returned ${response.status} ${response.statusText}`);
  }

  const raw = (await response.json()) as {
    name?: unknown;
    tvl?: unknown;
    mcap?: unknown;
    url?: unknown;
    twitter?: unknown;
    currentChainTvls?: unknown;
  };

  const history = Array.isArray(raw.tvl)
    ? raw.tvl
        .map((point) => {
          const entry = point as { date?: unknown; totalLiquidityUSD?: unknown };
          const date = num(entry.date);
          const value = num(entry.totalLiquidityUSD);
          return date !== null && value !== null ? { date, value } : null;
        })
        .filter((p): p is { date: number; value: number } => p !== null)
    : [];

  const latest = history.at(-1)?.value ?? 0;
  const monthAgo = Date.now() / 1000 - 30 * 24 * 60 * 60;
  const baseline = history.find((point) => point.date >= monthAgo)?.value ?? null;

  const chains = Object.entries((raw.currentChainTvls ?? {}) as Record<string, unknown>)
    .map(([name, value]) => ({ name, tvl: num(value) ?? 0 }))
    // DefiLlama mixes TVL buckets into this map: "OwnTokens", "staking", "pool2",
    // "borrowed" and friends are not chains and would render as fake rows.
    .filter((chain) => chain.tvl > 0 && !NON_CHAIN_KEYS.has(chain.name.toLowerCase()))
    .sort((a, b) => b.tvl - a.tvl);

  return {
    name: str(raw.name) ?? slug,
    tvl: latest,
    mcap: num(raw.mcap),
    chains,
    change30d: baseline && baseline > 0 ? ((latest - baseline) / baseline) * 100 : null,
    url: str(raw.url),
    twitter: str(raw.twitter),
    history: history.slice(-90),
  };
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function formatChange(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const arrow = value > 0 ? "▲" : value < 0 ? "▼" : "•";
  return `${arrow} ${Math.abs(value).toFixed(1)}%`;
}

/** Drop every cached payload so the next read hits the network (Refresh action). */
export function clearCache(): void {
  for (const key of [CACHE_KEY, CHAINS_CACHE, FEES_CACHE, PRICES_KEY]) cache.remove(key);
}

export function protocolPageUrl(slug: string): string {
  return `https://defillama.com/protocol/${slug}`;
}

export type Chain = { name: string; tvl: number; tokenSymbol: string | null };

export type FeeProtocol = {
  name: string;
  slug: string;
  category: string;
  fees24h: number | null;
  fees7d: number | null;
  change7d: number | null;
  logo: string | null;
};

const CHAINS_CACHE = "defillama:chains:v2";
const FEES_CACHE = "defillama:fees:v2";

export async function getChains(): Promise<{ chains: Chain[]; fetchedAt: number }> {
  const stored = cache.get(CHAINS_CACHE);
  if (stored) {
    try {
      const payload = JSON.parse(stored) as { chains: Chain[]; fetchedAt: number };
      if (Date.now() - payload.fetchedAt < CACHE_TTL && payload.chains.length > 0) return payload;
    } catch {
      cache.remove(CHAINS_CACHE);
    }
  }

  const response = await fetch("https://api.llama.fi/chains");
  if (!response.ok) throw new Error(`DefiLlama returned ${response.status} ${response.statusText}`);
  const raw = (await response.json()) as { name?: unknown; tvl?: unknown; tokenSymbol?: unknown }[];

  const chains = raw
    .map((entry) => {
      const name = str(entry.name);
      const tvl = num(entry.tvl);
      if (!name || tvl === null) return null;
      return { name, tvl, tokenSymbol: str(entry.tokenSymbol) } satisfies Chain;
    })
    .filter((chain): chain is Chain => chain !== null)
    .sort((a, b) => b.tvl - a.tvl);

  const payload = { chains, fetchedAt: Date.now() };
  if (chains.length > 0) cache.set(CHAINS_CACHE, JSON.stringify(payload));
  return payload;
}

export async function getFeeProtocols(): Promise<{ protocols: FeeProtocol[]; fetchedAt: number }> {
  const stored = cache.get(FEES_CACHE);
  if (stored) {
    try {
      const payload = JSON.parse(stored) as { protocols: FeeProtocol[]; fetchedAt: number };
      if (Date.now() - payload.fetchedAt < CACHE_TTL && payload.protocols.length > 0) return payload;
    } catch {
      cache.remove(FEES_CACHE);
    }
  }

  const response = await fetch(
    "https://api.llama.fi/overview/fees?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true"
  );
  if (!response.ok) throw new Error(`DefiLlama returned ${response.status} ${response.statusText}`);
  const raw = (await response.json()) as { protocols?: unknown };
  const list = Array.isArray(raw.protocols) ? raw.protocols : [];

  const protocols = list
    .map((entry) => {
      const item = entry as {
        name?: unknown;
        slug?: unknown;
        category?: unknown;
        total24h?: unknown;
        total7d?: unknown;
        change_7d?: unknown;
        logo?: unknown;
      };
      const name = str(item.name);
      const slug = str(item.slug);
      if (!name || !slug) return null;
      return {
        name,
        slug,
        category: str(item.category) ?? "Uncategorized",
        fees24h: num(item.total24h),
        fees7d: num(item.total7d),
        change7d: num(item.change_7d),
        logo: str(item.logo),
      } satisfies FeeProtocol;
    })
    .filter((p): p is FeeProtocol => p !== null)
    .sort((a, b) => (b.fees24h ?? 0) - (a.fees24h ?? 0));

  const payload = { protocols, fetchedAt: Date.now() };
  if (protocols.length > 0) cache.set(FEES_CACHE, JSON.stringify(payload));
  return payload;
}

export function chainPageUrl(name: string): string {
  return `https://defillama.com/chain/${encodeURIComponent(name)}`;
}

export function feesPageUrl(slug: string): string {
  return `https://defillama.com/fees/${slug}`;
}

export type LiveCoin = {
  id: string;
  symbol: string;
  name: string;
  price: number;
  change24h: number | null;
  marketCap: number | null;
  volume24h: number | null;
  high24h: number | null;
  low24h: number | null;
  rank: number | null;
  image: string | null;
};

const PRICES_KEY = "coins:prices:v1";
// Spot prices move by the second, so this cache is deliberately short: it only
// exists to keep Raycast's re-renders from hammering the free CoinGecko tier.
const PRICES_TTL = 15 * 1000;

function formatPrice(value: number): string {
  if (value >= 1000) return `$${value.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  if (value >= 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toPrecision(4)}`;
}

export { formatPrice };

export async function getLivePrices(): Promise<{ coins: LiveCoin[]; fetchedAt: number }> {
  const stored = cache.get(PRICES_KEY);
  if (stored) {
    try {
      const payload = JSON.parse(stored) as { coins: LiveCoin[]; fetchedAt: number };
      if (Date.now() - payload.fetchedAt < PRICES_TTL && payload.coins.length > 0) return payload;
    } catch {
      cache.remove(PRICES_KEY);
    }
  }

  const response = await fetch(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h"
  );
  if (!response.ok) throw new Error(`CoinGecko returned ${response.status} ${response.statusText}`);
  const raw = (await response.json()) as Array<Record<string, unknown>>;

  const coins = raw
    .map((entry) => {
      const price = num(entry.current_price);
      const symbol = str(entry.symbol);
      const name = str(entry.name);
      if (price === null || !symbol || !name) return null;
      return {
        id: str(entry.id) ?? symbol.toLowerCase(),
        symbol: symbol.toUpperCase(),
        name,
        price,
        change24h: num(entry.price_change_percentage_24h),
        marketCap: num(entry.market_cap),
        volume24h: num(entry.total_volume),
        high24h: num(entry.high_24h),
        low24h: num(entry.low_24h),
        rank: num(entry.market_cap_rank),
        image: str(entry.image),
      } satisfies LiveCoin;
    })
    .filter((coin): coin is LiveCoin => coin !== null);

  const payload = { coins, fetchedAt: Date.now() };
  if (coins.length > 0) cache.set(PRICES_KEY, JSON.stringify(payload));
  return payload;
}

/** DefiLlama serves chain marks from its icon CDN, keyed by the chain's display name. */
export function chainIconUrl(name: string): string {
  return `https://icons.llamao.fi/icons/chains/rsz_${encodeURIComponent(name)}.jpg`;
}

export function coinPageUrl(id: string): string {
  return `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`;
}

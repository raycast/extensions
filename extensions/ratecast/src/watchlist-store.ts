import { LocalStorage } from "@raycast/api";
import { WatchlistAsset } from "./types";

const WATCHLIST_STORAGE_KEY = "ratecast-watchlist-v1";
const QUOTE_CURRENCY_STORAGE_KEY = "ratecast-quote-currency-v1";
export const MAX_WATCHLIST_ITEMS = 12;

interface StoredQuoteCurrency {
  currency: string;
  lastPrefCurrency: string;
}

export const DEFAULT_WATCHLIST: WatchlistAsset[] = [
  { kind: "crypto", id: "crypto:bitcoin", coinId: "bitcoin", symbol: "BTC", name: "Bitcoin" },
  { kind: "crypto", id: "crypto:ethereum", coinId: "ethereum", symbol: "ETH", name: "Ethereum" },
];

function isValidAsset(value: unknown): value is WatchlistAsset {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  if (item.kind === "crypto") {
    return (
      typeof item.id === "string" &&
      typeof item.coinId === "string" &&
      typeof item.symbol === "string" &&
      typeof item.name === "string"
    );
  }
  if (item.kind === "fiat") {
    return (
      typeof item.id === "string" &&
      typeof item.from === "string" &&
      typeof item.to === "string" &&
      typeof item.name === "string"
    );
  }
  return false;
}

export async function loadWatchlist(): Promise<WatchlistAsset[]> {
  const raw = await LocalStorage.getItem<string>(WATCHLIST_STORAGE_KEY);
  if (raw === undefined) {
    return DEFAULT_WATCHLIST;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_WATCHLIST;
    return parsed.filter(isValidAsset).slice(0, MAX_WATCHLIST_ITEMS);
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

export async function saveWatchlist(assets: WatchlistAsset[]): Promise<WatchlistAsset[]> {
  const deduped: WatchlistAsset[] = [];
  const seen = new Set<string>();
  for (const asset of assets) {
    if (seen.has(asset.id)) continue;
    seen.add(asset.id);
    deduped.push(asset);
    if (deduped.length >= MAX_WATCHLIST_ITEMS) break;
  }
  await LocalStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(deduped));
  return deduped;
}

export async function resetWatchlist(): Promise<WatchlistAsset[]> {
  await LocalStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(DEFAULT_WATCHLIST));
  return DEFAULT_WATCHLIST;
}

export async function loadQuoteCurrency(prefCurrency: string): Promise<string> {
  const normalizedPref = (prefCurrency || "USD").toUpperCase();
  const raw = await LocalStorage.getItem<string>(QUOTE_CURRENCY_STORAGE_KEY);
  if (!raw) return normalizedPref;

  try {
    const parsed = JSON.parse(raw) as Partial<StoredQuoteCurrency>;
    if (typeof parsed.currency === "string" && parsed.lastPrefCurrency === normalizedPref) {
      return parsed.currency.toUpperCase();
    }
    if (parsed.lastPrefCurrency !== normalizedPref) {
      await LocalStorage.setItem(
        QUOTE_CURRENCY_STORAGE_KEY,
        JSON.stringify({ currency: normalizedPref, lastPrefCurrency: normalizedPref }),
      );
    }
    return normalizedPref;
  } catch {
    return normalizedPref;
  }
}

export async function saveQuoteCurrency(currency: string, prefCurrency: string): Promise<string> {
  const normalized = currency.toUpperCase();
  const normalizedPref = (prefCurrency || "USD").toUpperCase();
  const payload: StoredQuoteCurrency = { currency: normalized, lastPrefCurrency: normalizedPref };
  await LocalStorage.setItem(QUOTE_CURRENCY_STORAGE_KEY, JSON.stringify(payload));
  return normalized;
}

export function assetLabel(asset: WatchlistAsset): string {
  return asset.kind === "crypto" ? asset.symbol.toUpperCase() : `${asset.from}/${asset.to}`;
}

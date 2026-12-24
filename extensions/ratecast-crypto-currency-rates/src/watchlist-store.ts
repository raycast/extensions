import { LocalStorage } from "@raycast/api";
import { POPULAR_CRYPTOS } from "./currencies";
import {
  CryptoProviderId,
  FiatProviderId,
  isCryptoProviderId,
  isFiatProviderId,
  normalizeCryptoProvider,
  normalizeFiatProvider,
} from "./providers";
import { WatchlistAsset } from "./types";

const WATCHLIST_STORAGE_KEY = "ratecast-watchlist-v1";
const QUOTE_CURRENCY_STORAGE_KEY = "ratecast-quote-currency-v1";
const PROVIDERS_STORAGE_KEY = "ratecast-providers-v1";
export const MAX_WATCHLIST_ITEMS = 12;

interface StoredQuoteCurrency {
  currency: string;
  lastPrefCurrency: string;
}

export interface ActiveProviders {
  cryptoProvider: CryptoProviderId;
  fiatProvider: FiatProviderId;
}

interface StoredProviders {
  cryptoProvider: CryptoProviderId;
  lastPrefCrypto: CryptoProviderId;
  fiatProvider: FiatProviderId;
  lastPrefFiat: FiatProviderId;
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

function isGram(asset: WatchlistAsset): boolean {
  if (asset.kind !== "crypto") return false;

  // Yahoo search derived the coin ID from the name. A ticker alone can identify another token.
  const isYahooToncoin =
    asset.coinId === "toncoin" &&
    (asset.symbol === "TON" || asset.symbol === "TON11419") &&
    asset.yahooSymbol === `${asset.symbol}-USD`;
  return asset.coinId === "the-open-network" || isYahooToncoin;
}

export function sameWatchlistAsset(a: WatchlistAsset, b: WatchlistAsset): boolean {
  return a.id === b.id || (isGram(a) && isGram(b));
}

function normalizeToncoin(asset: WatchlistAsset): WatchlistAsset {
  if (!isGram(asset)) return asset;

  // Use Gram's verified quote sources without carrying over the old Yahoo ticker.
  const gram = POPULAR_CRYPTOS.find((coin) => coin.coinId === "the-open-network");
  return gram ? { ...gram, id: asset.id } : asset;
}

export async function loadWatchlist(): Promise<WatchlistAsset[]> {
  const raw = await LocalStorage.getItem<string>(WATCHLIST_STORAGE_KEY);
  if (raw === undefined) {
    return DEFAULT_WATCHLIST;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_WATCHLIST;
    return normalizeWatchlist(parsed.filter(isValidAsset));
  } catch {
    return DEFAULT_WATCHLIST;
  }
}

function normalizeWatchlist(assets: WatchlistAsset[]): WatchlistAsset[] {
  const deduped: WatchlistAsset[] = [];
  for (const asset of assets) {
    if (deduped.some((item) => sameWatchlistAsset(item, asset))) continue;
    deduped.push(normalizeToncoin(asset));
    if (deduped.length >= MAX_WATCHLIST_ITEMS) break;
  }
  return deduped;
}

export async function saveWatchlist(assets: WatchlistAsset[]): Promise<WatchlistAsset[]> {
  const deduped = normalizeWatchlist(assets);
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

export async function loadProviders(prefCrypto?: string, prefFiat?: string): Promise<ActiveProviders> {
  const normalizedPrefCrypto = normalizeCryptoProvider(prefCrypto);
  const normalizedPrefFiat = normalizeFiatProvider(prefFiat);
  const raw = await LocalStorage.getItem<string>(PROVIDERS_STORAGE_KEY);
  if (!raw) {
    return { cryptoProvider: normalizedPrefCrypto, fiatProvider: normalizedPrefFiat };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<StoredProviders>;
    const cryptoProvider =
      isCryptoProviderId(parsed.cryptoProvider) && parsed.lastPrefCrypto === normalizedPrefCrypto
        ? parsed.cryptoProvider
        : normalizedPrefCrypto;
    const fiatProvider =
      isFiatProviderId(parsed.fiatProvider) && parsed.lastPrefFiat === normalizedPrefFiat
        ? parsed.fiatProvider
        : normalizedPrefFiat;

    if (parsed.lastPrefCrypto !== normalizedPrefCrypto || parsed.lastPrefFiat !== normalizedPrefFiat) {
      const synced: StoredProviders = {
        cryptoProvider,
        lastPrefCrypto: normalizedPrefCrypto,
        fiatProvider,
        lastPrefFiat: normalizedPrefFiat,
      };
      await LocalStorage.setItem(PROVIDERS_STORAGE_KEY, JSON.stringify(synced));
    }

    return { cryptoProvider, fiatProvider };
  } catch {
    return { cryptoProvider: normalizedPrefCrypto, fiatProvider: normalizedPrefFiat };
  }
}

export async function saveCryptoProvider(
  provider: CryptoProviderId,
  prefCrypto?: string,
  prefFiat?: string,
): Promise<ActiveProviders> {
  const current = await loadProviders(prefCrypto, prefFiat);
  const next: ActiveProviders = {
    cryptoProvider: normalizeCryptoProvider(provider),
    fiatProvider: current.fiatProvider,
  };
  const payload: StoredProviders = {
    cryptoProvider: next.cryptoProvider,
    lastPrefCrypto: normalizeCryptoProvider(prefCrypto),
    fiatProvider: next.fiatProvider,
    lastPrefFiat: normalizeFiatProvider(prefFiat),
  };
  await LocalStorage.setItem(PROVIDERS_STORAGE_KEY, JSON.stringify(payload));
  return next;
}

export async function saveFiatProvider(
  provider: FiatProviderId,
  prefCrypto?: string,
  prefFiat?: string,
): Promise<ActiveProviders> {
  const current = await loadProviders(prefCrypto, prefFiat);
  const next: ActiveProviders = {
    cryptoProvider: current.cryptoProvider,
    fiatProvider: normalizeFiatProvider(provider),
  };
  const payload: StoredProviders = {
    cryptoProvider: next.cryptoProvider,
    lastPrefCrypto: normalizeCryptoProvider(prefCrypto),
    fiatProvider: next.fiatProvider,
    lastPrefFiat: normalizeFiatProvider(prefFiat),
  };
  await LocalStorage.setItem(PROVIDERS_STORAGE_KEY, JSON.stringify(payload));
  return next;
}

export function assetLabel(asset: WatchlistAsset): string {
  return asset.kind === "crypto" ? asset.symbol.toUpperCase() : `${asset.from}/${asset.to}`;
}

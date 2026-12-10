import { Cache } from "@raycast/api";
import { COINGECKO_VS_CURRENCIES, POPULAR_CRYPTOS, formatChangePercent, formatRate } from "./currencies";
import { ChartRange, CryptoAsset, FiatPairAsset, RateQuote, WatchlistAsset } from "./types";

const BINANCE_BASE = "https://data-api.binance.vision/api/v3";
const YAHOO_CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";
const YAHOO_SEARCH_BASE = "https://query1.finance.yahoo.com/v1/finance/search";
const COINGECKO_BASE = "https://api.coingecko.com/api/v3";
const COINBASE_BASE = "https://api.coinbase.com/v2";
const FRANKFURTER_BASE = "https://api.frankfurter.dev/v1";
const FAWAZ_CDN_BASE = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies";

const MAX_CHART_POINTS = 60;
const REQUEST_TIMEOUT_MS = 10_000;
const QUOTES_CACHE_TTL_MS = 45_000;
const FX_FACTOR_CACHE_TTL_MS = 5 * 60_000;

const apiCache = new Cache({ namespace: "ratecast-api-v1" });

interface CacheEnvelope<T> {
  value: T;
  expiresAt: number;
}

interface CoinGeckoMarketRow {
  id: string;
  symbol: string;
  name: string;
  current_price: number | null;
  price_change_percentage_24h: number | null;
  sparkline_in_7d?: {
    price?: number[];
  };
}

interface CoinGeckoSearchResponse {
  coins?: Array<{
    id: string;
    name: string;
    symbol: string;
  }>;
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
      };
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

interface YahooSearchResponse {
  quotes?: Array<{
    symbol?: string;
    shortname?: string;
    longname?: string;
    quoteType?: string;
  }>;
}

interface FrankfurterRangeResponse {
  rates?: Record<string, Record<string, number>>;
}

interface CoinbaseRatesResponse {
  data?: {
    rates?: Record<string, string>;
  };
}

function readCache<T>(key: string): T | undefined {
  try {
    const raw = apiCache.get(key);
    if (!raw) return undefined;
    const envelope = JSON.parse(raw) as CacheEnvelope<T>;
    if (Date.now() > envelope.expiresAt) return undefined;
    return envelope.value;
  } catch {
    return undefined;
  }
}

function writeCache<T>(key: string, value: T, ttlMs: number) {
  try {
    const envelope: CacheEnvelope<T> = { value, expiresAt: Date.now() + ttlMs };
    apiCache.set(key, JSON.stringify(envelope));
  } catch {
    // Ignore cache write errors so fresh data still renders.
  }
}

export function clearRateApiCache() {
  apiCache.clear();
}

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function downsamplePoints(points: number[], maxCount: number): number[] {
  if (points.length <= maxCount) return points;
  const result: number[] = [];
  const step = (points.length - 1) / (maxCount - 1);
  for (let i = 0; i < maxCount; i++) {
    result.push(points[Math.round(i * step)]);
  }
  return result;
}

function computeSeriesChangePercent(points: number[]): number | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points[points.length - 1];
  if (!Number.isFinite(first) || !Number.isFinite(last) || first === 0) return null;
  return ((last - first) / first) * 100;
}

function buildQuote(params: {
  id: string;
  kind: "crypto" | "fiat";
  label: string;
  name: string;
  coinId?: string;
  from?: string;
  to?: string;
  price: number;
  change24h: number | null;
  chartChange: number | null;
  quoteCurrency: string;
  points: number[];
}): RateQuote {
  const cleanPoints = downsamplePoints(
    params.points.filter((value) => Number.isFinite(value)),
    MAX_CHART_POINTS,
  );
  return {
    id: params.id,
    kind: params.kind,
    label: params.label,
    name: params.name,
    coinId: params.coinId,
    from: params.from,
    to: params.to,
    price: params.price,
    formattedPrice: formatRate(params.price, params.quoteCurrency),
    changePercent24h: params.change24h,
    formattedChange24h: formatChangePercent(params.change24h),
    chartChangePercent: params.chartChange,
    formattedChartChange: formatChangePercent(params.chartChange),
    quoteCurrency: params.quoteCurrency,
    points: cleanPoints,
  };
}

async function fetchBinanceSpotUsd(symbol: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(`${BINANCE_BASE}/ticker/price?symbol=${encodeURIComponent(`${symbol}USDT`)}`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { price?: string };
    const price = Number(payload.price);
    return Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

async function fetchFawazSpot(from: string, to: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const fromLower = from.toLowerCase();
    const toLower = to.toLowerCase();
    const response = await fetch(`${FAWAZ_CDN_BASE}/${encodeURIComponent(fromLower)}.json`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as Record<string, Record<string, number>>;
    const rate = payload[fromLower]?.[toLower];
    return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

async function fetchYahooSpot(ticker: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(`${YAHOO_CHART_BASE}/${encodeURIComponent(ticker)}?range=1d&interval=1h`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as YahooChartResponse;
    const price = payload.chart?.result?.[0]?.meta?.regularMarketPrice;
    return typeof price === "number" && Number.isFinite(price) && price > 0 ? price : null;
  } catch {
    return null;
  }
}

async function fetchFrankfurterSpot(from: string, to: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const response = await fetch(
      `${FRANKFURTER_BASE}/latest?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`,
      {
        signal: withTimeout(signal),
        headers: { Accept: "application/json" },
      },
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as { rates?: Record<string, number> };
    const rate = payload.rates?.[to];
    return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

/** Returns how many units of `targetCurrency` equal 1 USD. Cached for 5 minutes. */
async function getUsdToCurrencyFactor(targetCurrency: string, signal?: AbortSignal): Promise<number> {
  const target = targetCurrency.toUpperCase();
  if (target === "USD") return 1;

  const cacheKey = `fx-factor:${target}`;
  const cached = readCache<number>(cacheKey);
  if (cached !== undefined) return cached;

  let factor: number | null = null;
  if (target === "BTC" || target === "SATS") {
    const btcUsd =
      (await fetchBinanceSpotUsd("BTC", signal)) ??
      (await fetchYahooSpot("BTC-USD", signal)) ??
      (await fetchFawazSpot("BTC", "USD", signal));
    if (btcUsd && btcUsd > 0) {
      factor = target === "SATS" ? 100_000_000 / btcUsd : 1 / btcUsd;
    }
  } else if (target === "ETH") {
    const ethUsd =
      (await fetchBinanceSpotUsd("ETH", signal)) ??
      (await fetchYahooSpot("ETH-USD", signal)) ??
      (await fetchFawazSpot("ETH", "USD", signal));
    if (ethUsd && ethUsd > 0) {
      factor = 1 / ethUsd;
    }
  } else {
    factor =
      (await fetchYahooSpot(`USD${target}=X`, signal)) ??
      (await fetchFrankfurterSpot("USD", target, signal)) ??
      (await fetchFawazSpot("USD", target, signal));
  }

  if (!factor || !Number.isFinite(factor) || factor <= 0) {
    throw new Error(`Could not load USD/${target} conversion rate.`);
  }

  writeCache(cacheKey, factor, FX_FACTOR_CACHE_TTL_MS);
  return factor;
}

async function fetchCryptoFromBinance(
  asset: CryptoAsset,
  targetCurrency: string,
  usdFactor: number,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const symbol = asset.symbol.toUpperCase();
  if (symbol === "USDT") {
    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: symbol,
      name: asset.name,
      coinId: asset.coinId,
      price: usdFactor,
      change24h: 0,
      chartChange: 0,
      quoteCurrency: targetCurrency,
      points: [usdFactor, usdFactor],
    });
  }

  try {
    const interval = chartRange === "7d" ? "4h" : "30m";
    const limit = chartRange === "7d" ? 42 : 49;
    const url = `${BINANCE_BASE}/klines?symbol=${encodeURIComponent(`${symbol}USDT`)}&interval=${interval}&limit=${limit}`;
    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;

    const klines = (await response.json()) as Array<Array<string | number>>;
    if (!Array.isArray(klines) || klines.length === 0) return null;

    const closesUsd = klines.map((row) => Number(row[4])).filter((value) => Number.isFinite(value) && value > 0);
    if (closesUsd.length === 0) return null;

    const convertedPoints = closesUsd.map((value) => value * usdFactor);
    const price = convertedPoints[convertedPoints.length - 1];
    const dayPoints = chartRange === "7d" ? convertedPoints.slice(-7) : convertedPoints;
    const change24h = computeSeriesChangePercent(dayPoints);
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(convertedPoints) ?? change24h);

    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: symbol,
      name: asset.name,
      coinId: asset.coinId,
      price,
      change24h,
      chartChange,
      quoteCurrency: targetCurrency,
      points: convertedPoints,
    });
  } catch {
    return null;
  }
}

async function fetchCryptoFromYahoo(
  asset: CryptoAsset,
  targetCurrency: string,
  usdFactor: number,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const symbol = asset.symbol.toUpperCase();
  try {
    const url = `${YAHOO_CHART_BASE}/${encodeURIComponent(`${symbol}-USD`)}?range=5d&interval=1h`;
    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as YahooChartResponse;
    const result = payload.chart?.result?.[0];
    const closesUsd = (result?.indicators?.quote?.[0]?.close ?? []).filter(
      (value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0,
    );
    const spotUsd =
      typeof result?.meta?.regularMarketPrice === "number" && Number.isFinite(result.meta.regularMarketPrice)
        ? result.meta.regularMarketPrice
        : closesUsd[closesUsd.length - 1];
    if (typeof spotUsd !== "number" || !Number.isFinite(spotUsd) || spotUsd <= 0) return null;

    const dayUsd = closesUsd.slice(-25);
    const selectedUsd = chartRange === "24h" ? dayUsd : closesUsd;
    const points = (selectedUsd.length > 0 ? selectedUsd : [spotUsd]).map((value) => value * usdFactor);
    const price = spotUsd * usdFactor;
    const change24h = computeSeriesChangePercent(dayUsd.length >= 2 ? dayUsd : closesUsd);
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(points) ?? change24h);

    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: symbol,
      name: asset.name,
      coinId: asset.coinId,
      price,
      change24h,
      chartChange,
      quoteCurrency: targetCurrency,
      points,
    });
  } catch {
    return null;
  }
}

async function fetchCryptosFromCoinGecko(
  assets: CryptoAsset[],
  targetCurrency: string,
  usdFactor: number,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  try {
    const directSupported = COINGECKO_VS_CURRENCIES.has(targetCurrency.toLowerCase());
    const vs = directSupported ? targetCurrency.toLowerCase() : "usd";
    const multiplier = directSupported ? 1 : usdFactor;
    const ids = assets.map((asset) => asset.coinId).join(",");
    const url = `${COINGECKO_BASE}/coins/markets?vs_currency=${encodeURIComponent(vs)}&ids=${encodeURIComponent(ids)}&sparkline=true&price_change_percentage=24h`;

    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return quotes;

    const rows = (await response.json()) as CoinGeckoMarketRow[];
    const byCoinId = new Map(rows.map((row) => [row.id, row]));

    for (const asset of assets) {
      const row = byCoinId.get(asset.coinId);
      if (!row || typeof row.current_price !== "number" || !Number.isFinite(row.current_price)) continue;

      const price = row.current_price * multiplier;
      const sparkline = (row.sparkline_in_7d?.price ?? [])
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
        .map((value) => value * multiplier);
      const selected = chartRange === "24h" ? sparkline.slice(-24) : sparkline;
      const points = selected.length > 0 ? [...selected, price] : [price];
      const change24h =
        typeof row.price_change_percentage_24h === "number" && Number.isFinite(row.price_change_percentage_24h)
          ? row.price_change_percentage_24h
          : computeSeriesChangePercent(sparkline.slice(-24));
      const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(points) ?? change24h);

      quotes.set(
        asset.id,
        buildQuote({
          id: asset.id,
          kind: "crypto",
          label: asset.symbol.toUpperCase(),
          name: asset.name,
          coinId: asset.coinId,
          price,
          change24h,
          chartChange,
          quoteCurrency: targetCurrency,
          points,
        }),
      );
    }
  } catch {
    // Allow downstream fallbacks to handle unresolved assets.
  }

  return quotes;
}

async function fetchCryptoFromCoinbaseOrCdn(
  asset: CryptoAsset,
  targetCurrency: string,
  usdFactor: number,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const symbol = asset.symbol.toUpperCase();

  try {
    const response = await fetch(`${COINBASE_BASE}/exchange-rates?currency=${encodeURIComponent(symbol)}`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const payload = (await response.json()) as CoinbaseRatesResponse;
      const direct = Number(payload.data?.rates?.[targetCurrency]);
      const usd = Number(payload.data?.rates?.USD);
      const price =
        Number.isFinite(direct) && direct > 0 ? direct : Number.isFinite(usd) && usd > 0 ? usd * usdFactor : undefined;
      if (price !== undefined) {
        return buildQuote({
          id: asset.id,
          kind: "crypto",
          label: symbol,
          name: asset.name,
          coinId: asset.coinId,
          price,
          change24h: null,
          chartChange: null,
          quoteCurrency: targetCurrency,
          points: [],
        });
      }
    }
  } catch {
    // Fall through to CDN spot fallback.
  }

  const cdnDirect = await fetchFawazSpot(symbol, targetCurrency, signal);
  const cdnUsd = cdnDirect === null ? await fetchFawazSpot(symbol, "USD", signal) : null;
  const price = cdnDirect ?? (cdnUsd !== null ? cdnUsd * usdFactor : null);
  if (price === null) return null;

  return buildQuote({
    id: asset.id,
    kind: "crypto",
    label: symbol,
    name: asset.name,
    coinId: asset.coinId,
    price,
    change24h: null,
    chartChange: null,
    quoteCurrency: targetCurrency,
    points: [],
  });
}

async function fetchCryptoQuotes(
  assets: CryptoAsset[],
  baseCurrency: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  const targetCurrency = baseCurrency.toUpperCase();
  const usdFactor = await getUsdToCurrencyFactor(targetCurrency, signal);

  // 1. Primary: Binance Vision (high limit, 1h klines) -> Fallback 1: Yahoo Finance (1h chart)
  const unresolved: CryptoAsset[] = [];
  for (let i = 0; i < assets.length; i += 4) {
    signal?.throwIfAborted();
    const batch = assets.slice(i, i + 4);
    const settled = await Promise.all(
      batch.map(async (asset) => {
        const binance = await fetchCryptoFromBinance(asset, targetCurrency, usdFactor, chartRange, signal);
        if (binance) return { asset, quote: binance };

        const yahoo = await fetchCryptoFromYahoo(asset, targetCurrency, usdFactor, chartRange, signal);
        if (yahoo) return { asset, quote: yahoo };

        return { asset, quote: null };
      }),
    );
    for (const item of settled) {
      if (item.quote) {
        quotes.set(item.asset.id, item.quote);
      } else {
        unresolved.push(item.asset);
      }
    }
  }

  if (unresolved.length === 0) return quotes;

  // 2. Fallback 2: CoinGecko (batched single request for long-tail tokens)
  const cgQuotes = await fetchCryptosFromCoinGecko(unresolved, targetCurrency, usdFactor, chartRange, signal);
  const stillUnresolved: CryptoAsset[] = [];
  for (const asset of unresolved) {
    const quote = cgQuotes.get(asset.id);
    if (quote) {
      quotes.set(asset.id, quote);
    } else {
      stillUnresolved.push(asset);
    }
  }

  if (stillUnresolved.length === 0) return quotes;

  // 3. Fallback 3: Coinbase & jsDelivr Currency CDN (spot rate fallback)
  const finalSettled = await Promise.all(
    stillUnresolved.map((asset) => fetchCryptoFromCoinbaseOrCdn(asset, targetCurrency, usdFactor, signal)),
  );
  for (const quote of finalSettled) {
    if (quote) quotes.set(quote.id, quote);
  }

  return quotes;
}

async function fetchFiatFromYahoo(
  asset: FiatPairAsset,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const ticker = `${asset.from}${asset.to}=X`;
  try {
    const url = `${YAHOO_CHART_BASE}/${encodeURIComponent(ticker)}?range=5d&interval=1h`;
    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as YahooChartResponse;
    const result = payload.chart?.result?.[0];
    const closes = (result?.indicators?.quote?.[0]?.close ?? []).filter(
      (value): value is number => typeof value === "number" && Number.isFinite(value),
    );
    const price =
      typeof result?.meta?.regularMarketPrice === "number" && Number.isFinite(result.meta.regularMarketPrice)
        ? result.meta.regularMarketPrice
        : closes[closes.length - 1];
    if (typeof price !== "number" || !Number.isFinite(price)) return null;

    const dayPoints = closes.slice(-24);
    const selectedPoints = chartRange === "24h" ? dayPoints : closes;
    const change24h = computeSeriesChangePercent(dayPoints.length >= 2 ? dayPoints : closes);
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(selectedPoints) ?? change24h);

    return buildQuote({
      id: asset.id,
      kind: "fiat",
      label: `${asset.from}/${asset.to}`,
      name: asset.name,
      from: asset.from,
      to: asset.to,
      price,
      change24h,
      chartChange,
      quoteCurrency: asset.to,
      points: selectedPoints.length > 0 ? selectedPoints : [price],
    });
  } catch {
    return null;
  }
}

async function fetchFiatFromFrankfurter(asset: FiatPairAsset, signal?: AbortSignal): Promise<RateQuote | null> {
  try {
    const end = new Date();
    const start = new Date(end.getTime() - 14 * 24 * 60 * 60_000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const url = `${FRANKFURTER_BASE}/${startDate}..${endDate}?base=${encodeURIComponent(asset.from)}&symbols=${encodeURIComponent(asset.to)}`;

    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as FrankfurterRangeResponse;
    const entries = Object.entries(payload.rates ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, map]) => map[asset.to])
      .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
    if (entries.length === 0) return null;

    const price = entries[entries.length - 1];
    const change24h = entries.length >= 2 ? computeSeriesChangePercent(entries.slice(-2)) : null;
    const chartChange = computeSeriesChangePercent(entries) ?? change24h;

    return buildQuote({
      id: asset.id,
      kind: "fiat",
      label: `${asset.from}/${asset.to}`,
      name: asset.name,
      from: asset.from,
      to: asset.to,
      price,
      change24h,
      chartChange,
      quoteCurrency: asset.to,
      points: entries,
    });
  } catch {
    return null;
  }
}

async function fetchFiatFromCdn(asset: FiatPairAsset, signal?: AbortSignal): Promise<RateQuote | null> {
  const price = await fetchFawazSpot(asset.from, asset.to, signal);
  if (price === null) return null;

  return buildQuote({
    id: asset.id,
    kind: "fiat",
    label: `${asset.from}/${asset.to}`,
    name: asset.name,
    from: asset.from,
    to: asset.to,
    price,
    change24h: null,
    chartChange: null,
    quoteCurrency: asset.to,
    points: [],
  });
}

async function fetchFiatQuotes(
  assets: FiatPairAsset[],
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  for (let i = 0; i < assets.length; i += 4) {
    signal?.throwIfAborted();
    const batch = assets.slice(i, i + 4);
    const settled = await Promise.all(
      batch.map(async (asset) => {
        const yahoo = await fetchFiatFromYahoo(asset, chartRange, signal);
        if (yahoo) return yahoo;

        const frankfurter = await fetchFiatFromFrankfurter(asset, signal);
        if (frankfurter) return frankfurter;

        return fetchFiatFromCdn(asset, signal);
      }),
    );
    for (const quote of settled) {
      if (quote) quotes.set(quote.id, quote);
    }
  }

  return quotes;
}

export async function fetchWatchlistQuotes(
  assets: WatchlistAsset[],
  baseCurrency: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
  options?: { bypassCache?: boolean },
): Promise<RateQuote[]> {
  if (assets.length === 0) return [];

  const targetCurrency = baseCurrency.toUpperCase();
  const cacheKey = `quotes:${targetCurrency}:${chartRange}:${assets.map((asset) => asset.id).join(",")}`;

  if (!options?.bypassCache) {
    const cached = readCache<RateQuote[]>(cacheKey);
    if (cached && cached.length > 0) return cached;
  }

  const cryptos = assets.filter((asset): asset is CryptoAsset => asset.kind === "crypto");
  const fiats = assets.filter((asset): asset is FiatPairAsset => asset.kind === "fiat");

  const [cryptoResult, fiatResult] = await Promise.allSettled([
    fetchCryptoQuotes(cryptos, targetCurrency, chartRange, signal),
    fetchFiatQuotes(fiats, chartRange, signal),
  ]);

  const quoteMap = new Map<string, RateQuote>();
  let firstError: Error | undefined;

  if (cryptoResult.status === "fulfilled") {
    for (const [id, quote] of cryptoResult.value) quoteMap.set(id, quote);
  } else {
    firstError = cryptoResult.reason instanceof Error ? cryptoResult.reason : new Error(String(cryptoResult.reason));
  }

  if (fiatResult.status === "fulfilled") {
    for (const [id, quote] of fiatResult.value) quoteMap.set(id, quote);
  } else if (!firstError) {
    firstError = fiatResult.reason instanceof Error ? fiatResult.reason : new Error(String(fiatResult.reason));
  }

  const ordered = assets.map((asset) => quoteMap.get(asset.id)).filter((quote): quote is RateQuote => Boolean(quote));
  if (ordered.length === 0) {
    throw firstError ?? new Error("Could not load rates from any provider. Try refreshing.");
  }

  writeCache(cacheKey, ordered, QUOTES_CACHE_TTL_MS);
  return ordered;
}

async function searchCryptosFromYahoo(query: string, signal?: AbortSignal): Promise<CryptoAsset[]> {
  const url = `${YAHOO_SEARCH_BASE}?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0`;
  const response = await fetch(url, {
    signal: withTimeout(signal),
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
  });
  if (!response.ok) return [];

  const payload = (await response.json()) as YahooSearchResponse;
  const results: CryptoAsset[] = [];
  const seen = new Set<string>();

  for (const quote of payload.quotes ?? []) {
    if (quote.quoteType !== "CRYPTOCURRENCY" || !quote.symbol) continue;
    const symbol = quote.symbol.replace(/-(USD|EUR|GBP|BTC|ETH)$/i, "").toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);

    const rawName = (quote.shortname ?? quote.longname ?? symbol).replace(/\s+(USD|EUR|GBP|BTC|ETH)$/i, "").trim();
    const coinId = rawName.toLowerCase().replace(/[^a-z0-9]+/g, "-") || symbol.toLowerCase();
    results.push({
      kind: "crypto",
      id: `crypto:${coinId}`,
      coinId,
      symbol,
      name: rawName || symbol,
    });
  }

  return results;
}

export async function searchCryptos(query: string, signal?: AbortSignal): Promise<CryptoAsset[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const lower = trimmed.toLowerCase();
  const localMatches = POPULAR_CRYPTOS.filter(
    (coin) => coin.symbol.toLowerCase().includes(lower) || coin.name.toLowerCase().includes(lower),
  );

  let remoteMatches: CryptoAsset[] = [];
  try {
    const response = await fetch(`${COINGECKO_BASE}/search?query=${encodeURIComponent(trimmed)}`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const payload = (await response.json()) as CoinGeckoSearchResponse;
      remoteMatches = (payload.coins ?? []).slice(0, 15).map((coin) => ({
        kind: "crypto",
        id: `crypto:${coin.id}`,
        coinId: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
      }));
    } else {
      remoteMatches = await searchCryptosFromYahoo(trimmed, signal);
    }
  } catch {
    remoteMatches = await searchCryptosFromYahoo(trimmed, signal).catch(() => []);
  }

  const merged: CryptoAsset[] = [];
  const seenSymbols = new Set<string>();
  const seenIds = new Set<string>();

  for (const coin of [...localMatches, ...remoteMatches]) {
    if (
      seenIds.has(coin.id) ||
      (remoteMatches.length > 0 && seenSymbols.has(coin.symbol) && localMatches.some((l) => l.symbol === coin.symbol))
    ) {
      continue;
    }
    seenIds.add(coin.id);
    seenSymbols.add(coin.symbol);
    merged.push(coin);
    if (merged.length >= 15) break;
  }

  return merged;
}

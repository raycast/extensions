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
const PER_REQUEST_TIMEOUT_MS = 5_000;
const TOTAL_LOAD_BUDGET_MS = 22_000;
const QUOTES_CACHE_TTL_MS = 45_000;
const FX_FACTOR_CACHE_TTL_MS = 5 * 60_000;
const MARKET_DATA_GRACE_MS = 10 * 60_000;

/** Verified CoinGecko ID -> Binance/Yahoo symbol mappings to prevent ticker collisions. */
const VERIFIED_SYMBOL_BY_COIN_ID: Record<string, string> = Object.fromEntries(
  POPULAR_CRYPTOS.map((coin) => [coin.coinId, coin.symbol.toUpperCase()]),
);

const apiCache = new Cache({ namespace: "ratecast-api-v3" });

interface CacheEnvelope<T> {
  value: T;
  expiresAt: number;
}

interface TimedPoint {
  time: number;
  value: number;
}

interface ConversionSeries {
  spot: number;
  points: TimedPoint[];
}

interface CoinGeckoMarketRow {
  id: string;
  symbol: string;
  name: string;
  current_price: number | null;
  last_updated?: string | null;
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
        regularMarketTime?: number;
        chartPreviousClose?: number;
      };
      timestamp?: number[];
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

function withTimeout(signal?: AbortSignal, timeoutMs = PER_REQUEST_TIMEOUT_MS): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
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

/** Looks up the conversion rate nearest to timestamp `time` in a sorted series. */
function rateAtTime(series: ConversionSeries, time: number): number {
  const pts = series.points;
  if (pts.length === 0) return series.spot;
  if (time <= pts[0].time) return pts[0].value;
  if (time >= pts[pts.length - 1].time) return pts[pts.length - 1].value;

  let lo = 0;
  let hi = pts.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].time <= time) lo = mid;
    else hi = mid;
  }
  return Math.abs(time - pts[lo].time) <= Math.abs(pts[hi].time - time) ? pts[lo].value : pts[hi].value;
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

function extractYahooTimedPoints(
  payload: YahooChartResponse,
  windowMs: number,
): { spot: number | null; spotTime?: number; points: TimedPoint[] } {
  const result = payload.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const closes = result?.indicators?.quote?.[0]?.close ?? [];
  const allPoints: TimedPoint[] = [];

  for (let i = 0; i < Math.min(timestamps.length, closes.length); i++) {
    const ts = timestamps[i];
    const close = closes[i];
    if (typeof ts === "number" && typeof close === "number" && Number.isFinite(close) && close > 0) {
      allPoints.push({ time: ts * 1000, value: close });
    }
  }

  const latestTime = allPoints.length > 0 ? allPoints[allPoints.length - 1].time : Date.now();
  const cutoff = latestTime - windowMs;
  const trimmed = allPoints.filter((point) => point.time >= cutoff);
  const points = trimmed.length >= 2 ? trimmed : allPoints;
  const metaSpot = result?.meta?.regularMarketPrice;
  if (typeof metaSpot === "number" && Number.isFinite(metaSpot) && metaSpot > 0) {
    const time = result?.meta?.regularMarketTime;
    return { spot: metaSpot, spotTime: typeof time === "number" ? time * 1000 : undefined, points };
  }
  const latest = points[points.length - 1];
  return { spot: latest?.value ?? null, spotTime: latest?.time, points };
}

function isRecentMarketTime(time: number | undefined, maxAgeMs: number): boolean {
  if (time === undefined || !Number.isFinite(time)) return false;
  const age = Date.now() - time;
  return age >= -MARKET_DATA_GRACE_MS && age <= maxAgeMs + MARKET_DATA_GRACE_MS;
}

async function fetchBinanceTimedUsd(
  symbol: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<TimedPoint[] | null> {
  try {
    const interval = chartRange === "7d" ? "4h" : "30m";
    const limit = chartRange === "7d" ? 43 : 49;
    const url = `${BINANCE_BASE}/klines?symbol=${encodeURIComponent(`${symbol}USDT`)}&interval=${interval}&limit=${limit}`;
    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;

    const klines = (await response.json()) as Array<Array<string | number>>;
    if (!Array.isArray(klines) || klines.length === 0) return null;

    const points: TimedPoint[] = [];
    for (const row of klines) {
      const time = Number(row[0]);
      const close = Number(row[4]);
      if (Number.isFinite(time) && Number.isFinite(close) && close > 0) {
        points.push({ time, value: close });
      }
    }
    // A delisted pair can still return HTTP 200 with historical candles.
    // Binance timestamps are candle open times, so allow one full candle plus a grace period.
    const intervalMs = (chartRange === "7d" ? 240 : 30) * 60_000;
    const latest = points[points.length - 1];
    return isRecentMarketTime(latest?.time, intervalMs) ? points : null;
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

async function fetchYahooSeries(
  ticker: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<ConversionSeries | null> {
  try {
    const rangeParam = chartRange === "7d" ? "7d" : "2d";
    const intervalParam = chartRange === "7d" ? "1h" : "30m";
    const windowMs = (chartRange === "7d" ? 7 : 1) * 24 * 60 * 60_000;
    const url = `${YAHOO_CHART_BASE}/${encodeURIComponent(ticker)}?range=${rangeParam}&interval=${intervalParam}`;
    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as YahooChartResponse;
    const { spot, spotTime, points } = extractYahooTimedPoints(payload, windowMs);
    if (spot === null) return null;
    // Crypto markets trade around the clock. Do not apply this check to fiat FX (e.g. weekends).
    if (ticker.endsWith("-USD")) {
      const intervalMs = (chartRange === "7d" ? 60 : 30) * 60_000;
      if (!isRecentMarketTime(spotTime, intervalMs)) return null;
    }
    return { spot, points };
  } catch {
    return null;
  }
}

async function fetchFrankfurterSeries(
  from: string,
  to: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<ConversionSeries | null> {
  try {
    const end = new Date();
    const lookbackDays = chartRange === "7d" ? 11 : 5;
    const start = new Date(end.getTime() - lookbackDays * 24 * 60 * 60_000);
    const startDate = start.toISOString().slice(0, 10);
    const endDate = end.toISOString().slice(0, 10);
    const url = `${FRANKFURTER_BASE}/${startDate}..${endDate}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`;

    const response = await fetch(url, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as FrankfurterRangeResponse;
    const allPoints: TimedPoint[] = Object.entries(payload.rates ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateStr, map]) => ({ time: Date.parse(`${dateStr}T16:00:00Z`), value: map[to] }))
      .filter(
        (point) => Number.isFinite(point.time) && typeof point.value === "number" && Number.isFinite(point.value),
      );

    if (allPoints.length === 0) return null;
    const points = chartRange === "24h" ? allPoints.slice(-2) : allPoints.slice(-7);
    return { spot: points[points.length - 1].value, points };
  } catch {
    return null;
  }
}

/** Returns spot and historical conversion series for `1 USD -> targetCurrency`. Cached for 5 minutes. */
async function getUsdToCurrencySeries(
  targetCurrency: string,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<ConversionSeries> {
  const target = targetCurrency.toUpperCase();
  if (target === "USD") return { spot: 1, points: [] };

  const cacheKey = `fx-series:${target}:${chartRange}`;
  const cached = readCache<ConversionSeries>(cacheKey);
  if (cached) return cached;

  let series: ConversionSeries | null = null;
  if (target === "BTC" || target === "SATS" || target === "ETH") {
    const baseSym = target === "ETH" ? "ETH" : "BTC";
    const scale = target === "SATS" ? 100_000_000 : 1;
    const binancePts = await fetchBinanceTimedUsd(baseSym, chartRange, signal);
    if (binancePts && binancePts.length > 0) {
      const converted = binancePts.map((pt) => ({ time: pt.time, value: scale / pt.value }));
      series = { spot: converted[converted.length - 1].value, points: converted };
    } else {
      const yahoo = await fetchYahooSeries(`${baseSym}-USD`, chartRange, signal);
      if (yahoo) {
        series = {
          spot: scale / yahoo.spot,
          points: yahoo.points.map((pt) => ({ time: pt.time, value: scale / pt.value })),
        };
      } else {
        const spotUsd = await fetchFawazSpot(baseSym, "USD", signal);
        if (spotUsd) series = { spot: scale / spotUsd, points: [] };
      }
    }
  } else {
    series =
      (await fetchYahooSeries(`USD${target}=X`, chartRange, signal)) ??
      (await fetchFrankfurterSeries("USD", target, chartRange, signal));
    if (!series) {
      const cdnSpot = await fetchFawazSpot("USD", target, signal);
      if (cdnSpot) series = { spot: cdnSpot, points: [] };
    }
  }

  if (!series || !Number.isFinite(series.spot) || series.spot <= 0) {
    throw new Error(`Could not load USD/${target} conversion rate.`);
  }

  writeCache(cacheKey, series, FX_FACTOR_CACHE_TTL_MS);
  return series;
}

function convertTimedPoints(usdPoints: TimedPoint[], conversion: ConversionSeries): number[] {
  return usdPoints.map((pt) => pt.value * rateAtTime(conversion, pt.time));
}

function buildIdentityQuote(asset: CryptoAsset, targetCurrency: string, fixedValue: number): RateQuote {
  return buildQuote({
    id: asset.id,
    kind: "crypto",
    label: asset.symbol.toUpperCase(),
    name: asset.name,
    coinId: asset.coinId,
    price: fixedValue,
    change24h: 0,
    chartChange: 0,
    quoteCurrency: targetCurrency,
    points: [fixedValue, fixedValue],
  });
}

function hasHistoricalConversion(targetCurrency: string, conversion: ConversionSeries): boolean {
  return targetCurrency === "USD" || conversion.points.length >= 2;
}

async function fetchCryptoFromBinance(
  asset: CryptoAsset,
  verifiedSymbol: string,
  targetCurrency: string,
  conversion: ConversionSeries,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const canConvertHistory = hasHistoricalConversion(targetCurrency, conversion);

  if (verifiedSymbol === "USDT") {
    if (targetCurrency === "USD") {
      return buildIdentityQuote(asset, targetCurrency, 1);
    }
    if (!canConvertHistory) {
      return buildQuote({
        id: asset.id,
        kind: "crypto",
        label: verifiedSymbol,
        name: asset.name,
        coinId: asset.coinId,
        price: conversion.spot,
        change24h: null,
        chartChange: null,
        quoteCurrency: targetCurrency,
        points: [],
      });
    }
    const allValues = conversion.points.map((pt) => pt.value);
    const latestTime = conversion.points[conversion.points.length - 1].time;
    const dayCutoff = latestTime - 24 * 60 * 60_000;
    const dayPoints = conversion.points.filter((pt) => pt.time >= dayCutoff).map((pt) => pt.value);
    const change24h = computeSeriesChangePercent(dayPoints.length >= 2 ? dayPoints : allValues.slice(-2));
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(allValues) ?? change24h);
    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: verifiedSymbol,
      name: asset.name,
      coinId: asset.coinId,
      price: conversion.spot,
      change24h,
      chartChange,
      quoteCurrency: targetCurrency,
      points: allValues,
    });
  }

  const usdPoints = await fetchBinanceTimedUsd(verifiedSymbol, chartRange, signal);
  if (!usdPoints || usdPoints.length === 0) return null;

  const price = usdPoints[usdPoints.length - 1].value * conversion.spot;
  if (!canConvertHistory) {
    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: verifiedSymbol,
      name: asset.name,
      coinId: asset.coinId,
      price,
      change24h: null,
      chartChange: null,
      quoteCurrency: targetCurrency,
      points: [],
    });
  }

  const convertedPoints = convertTimedPoints(usdPoints, conversion);
  const dayPoints = chartRange === "7d" ? convertedPoints.slice(-7) : convertedPoints;
  const change24h = computeSeriesChangePercent(dayPoints);
  const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(convertedPoints) ?? change24h);

  return buildQuote({
    id: asset.id,
    kind: "crypto",
    label: verifiedSymbol,
    name: asset.name,
    coinId: asset.coinId,
    price,
    change24h,
    chartChange,
    quoteCurrency: targetCurrency,
    points: convertedPoints,
  });
}

async function fetchCryptoFromYahoo(
  asset: CryptoAsset,
  yahooTicker: string,
  targetCurrency: string,
  conversion: ConversionSeries,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  const yahoo = await fetchYahooSeries(yahooTicker, chartRange, signal);
  if (!yahoo) return null;

  const price = yahoo.spot * conversion.spot;
  if (!hasHistoricalConversion(targetCurrency, conversion)) {
    return buildQuote({
      id: asset.id,
      kind: "crypto",
      label: asset.symbol.toUpperCase(),
      name: asset.name,
      coinId: asset.coinId,
      price,
      change24h: null,
      chartChange: null,
      quoteCurrency: targetCurrency,
      points: [],
    });
  }

  const convertedPoints =
    yahoo.points.length > 0 ? convertTimedPoints(yahoo.points, conversion) : [yahoo.spot * conversion.spot];
  const dayPoints = chartRange === "7d" ? convertedPoints.slice(-25) : convertedPoints;
  const change24h = computeSeriesChangePercent(dayPoints);
  const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(convertedPoints) ?? change24h);

  return buildQuote({
    id: asset.id,
    kind: "crypto",
    label: asset.symbol.toUpperCase(),
    name: asset.name,
    coinId: asset.coinId,
    price,
    change24h,
    chartChange,
    quoteCurrency: targetCurrency,
    points: convertedPoints,
  });
}

async function fetchCryptosFromCoinGecko(
  assets: CryptoAsset[],
  targetCurrency: string,
  conversion: ConversionSeries,
  chartRange: ChartRange,
  signal?: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  try {
    const directSupported = COINGECKO_VS_CURRENCIES.has(targetCurrency.toLowerCase());
    const canConvertHistory = directSupported || hasHistoricalConversion(targetCurrency, conversion);
    const vs = directSupported ? targetCurrency.toLowerCase() : "usd";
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

      const updatedAt = typeof row.last_updated === "string" ? Date.parse(row.last_updated) : NaN;
      // Apply the same freshness limit as a 30-minute crypto quote, regardless of chart range.
      if (!isRecentMarketTime(updatedAt, 30 * 60_000)) continue;

      const price = directSupported ? row.current_price : row.current_price * conversion.spot;
      if (!canConvertHistory) {
        quotes.set(
          asset.id,
          buildQuote({
            id: asset.id,
            kind: "crypto",
            label: asset.symbol.toUpperCase(),
            name: asset.name,
            coinId: asset.coinId,
            price,
            change24h: null,
            chartChange: null,
            quoteCurrency: targetCurrency,
            points: [],
          }),
        );
        continue;
      }

      const rawSparkline = (row.sparkline_in_7d?.price ?? []).filter(
        (value): value is number => typeof value === "number" && Number.isFinite(value),
      );
      const timedSparkline: TimedPoint[] = rawSparkline.map((value, idx) => ({
        time: updatedAt - (rawSparkline.length - 1 - idx) * 60 * 60_000,
        value,
      }));
      const selectedTimed = chartRange === "24h" ? timedSparkline.slice(-24) : timedSparkline;

      const points = directSupported
        ? [...selectedTimed.map((pt) => pt.value), price]
        : [...convertTimedPoints(selectedTimed, conversion), price];
      const daySeries = directSupported
        ? timedSparkline.slice(-24).map((pt) => pt.value)
        : convertTimedPoints(timedSparkline.slice(-24), conversion);

      const change24h =
        directSupported &&
        typeof row.price_change_percentage_24h === "number" &&
        Number.isFinite(row.price_change_percentage_24h)
          ? row.price_change_percentage_24h
          : computeSeriesChangePercent(daySeries);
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
  verifiedSymbol: string,
  targetCurrency: string,
  conversion: ConversionSeries,
  signal?: AbortSignal,
): Promise<RateQuote | null> {
  try {
    const response = await fetch(`${COINBASE_BASE}/exchange-rates?currency=${encodeURIComponent(verifiedSymbol)}`, {
      signal: withTimeout(signal),
      headers: { Accept: "application/json" },
    });
    if (response.ok) {
      const payload = (await response.json()) as CoinbaseRatesResponse;
      const direct = Number(payload.data?.rates?.[targetCurrency]);
      const usd = Number(payload.data?.rates?.USD);
      const price =
        Number.isFinite(direct) && direct > 0
          ? direct
          : Number.isFinite(usd) && usd > 0
            ? usd * conversion.spot
            : undefined;
      if (price !== undefined) {
        return buildQuote({
          id: asset.id,
          kind: "crypto",
          label: verifiedSymbol,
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

  const cdnDirect = await fetchFawazSpot(verifiedSymbol, targetCurrency, signal);
  const cdnUsd = cdnDirect === null ? await fetchFawazSpot(verifiedSymbol, "USD", signal) : null;
  const price = cdnDirect ?? (cdnUsd !== null ? cdnUsd * conversion.spot : null);
  if (price === null) return null;

  return buildQuote({
    id: asset.id,
    kind: "crypto",
    label: verifiedSymbol,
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
  signal: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  const targetCurrency = baseCurrency.toUpperCase();

  // Resolve exact identity pairs (BTC/BTC, BTC/SATS, ETH/ETH) immediately without network calls.
  const remaining: CryptoAsset[] = [];
  for (const asset of assets) {
    if (asset.coinId === "bitcoin" && targetCurrency === "BTC") {
      quotes.set(asset.id, buildIdentityQuote(asset, targetCurrency, 1));
    } else if (asset.coinId === "bitcoin" && targetCurrency === "SATS") {
      quotes.set(asset.id, buildIdentityQuote(asset, targetCurrency, 100_000_000));
    } else if (asset.coinId === "ethereum" && targetCurrency === "ETH") {
      quotes.set(asset.id, buildIdentityQuote(asset, targetCurrency, 1));
    } else {
      remaining.push(asset);
    }
  }
  if (remaining.length === 0) return quotes;

  const conversion = await getUsdToCurrencySeries(targetCurrency, chartRange, signal);

  // Split verified symbols (Binance -> Yahoo), Yahoo-sourced tickers (exact Yahoo symbol), and custom CoinGecko IDs.
  const verifiedAssets: Array<{ asset: CryptoAsset; symbol: string }> = [];
  const yahooOnlyAssets: CryptoAsset[] = [];
  const coinIdOnlyAssets: CryptoAsset[] = [];
  for (const asset of remaining) {
    const verified = VERIFIED_SYMBOL_BY_COIN_ID[asset.coinId];
    if (verified) verifiedAssets.push({ asset, symbol: verified });
    else if (asset.yahooSymbol) yahooOnlyAssets.push(asset);
    else coinIdOnlyAssets.push(asset);
  }

  // Fetch verified symbols (Binance -> Yahoo), Yahoo-sourced tickers, and custom CoinGecko IDs in parallel.
  const unresolvedVerified: Array<{ asset: CryptoAsset; symbol: string }> = [];

  await Promise.all([
    (async () => {
      const settled = await Promise.all(
        verifiedAssets.map(async ({ asset, symbol }) => {
          if (signal.aborted) return { asset, symbol, quote: null };
          const binance = await fetchCryptoFromBinance(asset, symbol, targetCurrency, conversion, chartRange, signal);
          if (binance) return { asset, symbol, quote: binance };
          if (signal.aborted) return { asset, symbol, quote: null };
          const yahoo = await fetchCryptoFromYahoo(
            asset,
            `${symbol}-USD`,
            targetCurrency,
            conversion,
            chartRange,
            signal,
          );
          return { asset, symbol, quote: yahoo };
        }),
      );
      for (const item of settled) {
        if (item.quote) quotes.set(item.asset.id, item.quote);
        else unresolvedVerified.push({ asset: item.asset, symbol: item.symbol });
      }
    })(),
    (async () => {
      const settled = await Promise.all(
        yahooOnlyAssets.map(async (asset) => {
          if (signal.aborted || !asset.yahooSymbol) return null;
          return fetchCryptoFromYahoo(asset, asset.yahooSymbol, targetCurrency, conversion, chartRange, signal);
        }),
      );
      for (const quote of settled) {
        if (quote) quotes.set(quote.id, quote);
      }
    })(),
    (async () => {
      if (coinIdOnlyAssets.length === 0 || signal.aborted) return;
      const cgQuotes = await fetchCryptosFromCoinGecko(
        coinIdOnlyAssets,
        targetCurrency,
        conversion,
        chartRange,
        signal,
      );
      for (const [id, quote] of cgQuotes) quotes.set(id, quote);
    })(),
  ]);

  if (unresolvedVerified.length === 0 || signal.aborted) return quotes;

  // Fallback for unresolved verified assets: CoinGecko batch -> Coinbase/CDN spot.
  const cgFallback = await fetchCryptosFromCoinGecko(
    unresolvedVerified.map((item) => item.asset),
    targetCurrency,
    conversion,
    chartRange,
    signal,
  );
  const finalUnresolved: Array<{ asset: CryptoAsset; symbol: string }> = [];
  for (const item of unresolvedVerified) {
    const quote = cgFallback.get(item.asset.id);
    if (quote) quotes.set(item.asset.id, quote);
    else finalUnresolved.push(item);
  }

  if (finalUnresolved.length === 0 || signal.aborted) return quotes;

  const spotSettled = await Promise.all(
    finalUnresolved.map(({ asset, symbol }) =>
      // Coinbase still uses TON and the CDN's GRAM identity is not verified. Avoid ticker-only
      // fallbacks for this rebranded asset rather than risk a quote for another token.
      asset.coinId === "the-open-network"
        ? null
        : fetchCryptoFromCoinbaseOrCdn(asset, symbol, targetCurrency, conversion, signal),
    ),
  );
  for (const quote of spotSettled) {
    if (quote) quotes.set(quote.id, quote);
  }

  return quotes;
}

async function fetchFiatQuote(
  asset: FiatPairAsset,
  chartRange: ChartRange,
  signal: AbortSignal,
): Promise<RateQuote | null> {
  if (signal.aborted) return null;

  const yahoo = await fetchYahooSeries(`${asset.from}${asset.to}=X`, chartRange, signal);
  if (yahoo) {
    const values = yahoo.points.map((pt) => pt.value);
    const dayPoints = chartRange === "7d" ? values.slice(-25) : values;
    const change24h = computeSeriesChangePercent(dayPoints);
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(values) ?? change24h);
    return buildQuote({
      id: asset.id,
      kind: "fiat",
      label: `${asset.from}/${asset.to}`,
      name: asset.name,
      from: asset.from,
      to: asset.to,
      price: yahoo.spot,
      change24h,
      chartChange,
      quoteCurrency: asset.to,
      points: values.length > 0 ? values : [yahoo.spot],
    });
  }

  if (signal.aborted) return null;

  const frankfurter = await fetchFrankfurterSeries(asset.from, asset.to, chartRange, signal);
  if (frankfurter) {
    const values = frankfurter.points.map((pt) => pt.value);
    const change24h = values.length >= 2 ? computeSeriesChangePercent(values.slice(-2)) : null;
    const chartChange = chartRange === "24h" ? change24h : (computeSeriesChangePercent(values) ?? change24h);
    return buildQuote({
      id: asset.id,
      kind: "fiat",
      label: `${asset.from}/${asset.to}`,
      name: asset.name,
      from: asset.from,
      to: asset.to,
      price: frankfurter.spot,
      change24h,
      chartChange,
      quoteCurrency: asset.to,
      points: values,
    });
  }

  if (signal.aborted) return null;

  const cdnSpot = await fetchFawazSpot(asset.from, asset.to, signal);
  if (cdnSpot === null) return null;

  return buildQuote({
    id: asset.id,
    kind: "fiat",
    label: `${asset.from}/${asset.to}`,
    name: asset.name,
    from: asset.from,
    to: asset.to,
    price: cdnSpot,
    change24h: null,
    chartChange: null,
    quoteCurrency: asset.to,
    points: [],
  });
}

async function fetchFiatQuotes(
  assets: FiatPairAsset[],
  chartRange: ChartRange,
  signal: AbortSignal,
): Promise<Map<string, RateQuote>> {
  const quotes = new Map<string, RateQuote>();
  if (assets.length === 0) return quotes;

  const settled = await Promise.all(assets.map((asset) => fetchFiatQuote(asset, chartRange, signal)));
  for (const quote of settled) {
    if (quote) quotes.set(quote.id, quote);
  }
  return quotes;
}

function makeUnavailableQuote(asset: WatchlistAsset, quoteCurrency: string): RateQuote {
  const label = asset.kind === "crypto" ? asset.symbol.toUpperCase() : `${asset.from}/${asset.to}`;
  return {
    id: asset.id,
    kind: asset.kind,
    label,
    name: asset.name,
    coinId: asset.kind === "crypto" ? asset.coinId : undefined,
    from: asset.kind === "fiat" ? asset.from : undefined,
    to: asset.kind === "fiat" ? asset.to : undefined,
    price: Number.NaN,
    formattedPrice: "Unavailable",
    changePercent24h: null,
    formattedChange24h: "",
    chartChangePercent: null,
    formattedChartChange: "",
    quoteCurrency: asset.kind === "fiat" ? asset.to : quoteCurrency,
    points: [],
    unavailable: true,
  };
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

  // Bound the entire load below Raycast's 30-second widget timeout.
  const loadSignal = withTimeout(signal, TOTAL_LOAD_BUDGET_MS);
  const cryptos = assets.filter((asset): asset is CryptoAsset => asset.kind === "crypto");
  const fiats = assets.filter((asset): asset is FiatPairAsset => asset.kind === "fiat");

  const [cryptoResult, fiatResult] = await Promise.allSettled([
    fetchCryptoQuotes(cryptos, targetCurrency, chartRange, loadSignal),
    fetchFiatQuotes(fiats, chartRange, loadSignal),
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

  const loadedCount = assets.reduce((count, asset) => count + (quoteMap.has(asset.id) ? 1 : 0), 0);
  if (loadedCount === 0) {
    throw firstError ?? new Error("Could not load rates from any provider. Try refreshing.");
  }

  const ordered = assets.map((asset) => quoteMap.get(asset.id) ?? makeUnavailableQuote(asset, targetCurrency));

  // Only cache complete results so partially unavailable items retry on the next refresh.
  if (loadedCount === assets.length) {
    writeCache(cacheKey, ordered, QUOTES_CACHE_TTL_MS);
  }
  return ordered;
}

async function searchCryptosFromYahoo(query: string, signal?: AbortSignal): Promise<CryptoAsset[]> {
  const url = `${YAHOO_SEARCH_BASE}?q=${encodeURIComponent(query)}&quotesCount=12&newsCount=0`;
  const response = await fetch(url, {
    signal: withTimeout(signal),
    headers: { Accept: "application/json", "User-Agent": "Mozilla/5.0" },
  });
  if (!response.ok) {
    throw new Error(`Search failed (HTTP ${response.status}).`);
  }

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
    const yahooTicker = quote.symbol.endsWith("-USD") ? quote.symbol : `${symbol}-USD`;
    results.push({
      kind: "crypto",
      id: `crypto:${coinId}`,
      coinId,
      symbol,
      name: rawName || symbol,
      yahooSymbol: yahooTicker,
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
  let remoteError: Error | undefined;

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
  } catch (cause) {
    try {
      remoteMatches = await searchCryptosFromYahoo(trimmed, signal);
    } catch (fallbackCause) {
      remoteError =
        fallbackCause instanceof Error
          ? fallbackCause
          : cause instanceof Error
            ? cause
            : new Error("Could not reach search providers.");
    }
  }

  if (remoteError && localMatches.length === 0) {
    throw remoteError;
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

import { loadFavorites } from "../favorites-store";
import { changeIcon, formatChangePercent, formatMoney } from "../utils";
import yahooFinance from "../yahoo-finance";
import client from "../yahoo-finance/client";

/** Quotes for up to 12 View Stocks favorites, in their saved order. */
export async function loadWatchlist(signal: AbortSignal) {
  const watchlist = [...new Set(await loadFavorites())].slice(0, 12);
  if (!watchlist.length) return [];
  const { result } = await yahooFinance.quote(watchlist, signal);
  return watchlist.flatMap((symbol) => {
    const quote = result.find((quote) => quote.symbol === symbol);
    if (!quote) return [];
    const price = yahooFinance.currentPriceInfo(quote);
    return [
      {
        symbol,
        price: formatMoney(price.price ?? quote.regularMarketPrice, quote.currency),
        change: formatChangePercent(price.changePercent ?? quote.regularMarketChangePercent),
        // An arrow tinted by the day's movement; its tint also colors the change and the chart's line.
        icon: changeIcon(price.change ?? quote.regularMarketChange),
      },
    ];
  });
}

type ChartResponse = {
  chart: { result?: { indicators: { quote: { close: (number | null)[] }[] } }[]; error?: unknown };
};
export async function loadCharts(signal: AbortSignal) {
  const watchlist = await loadWatchlist(signal);
  const loadChart = async (stock: (typeof watchlist)[number]) => {
    const result = await client.get<ChartResponse>(
      `/v8/finance/chart/${encodeURIComponent(stock.symbol)}`,
      { range: "1d", interval: "5m" },
      signal,
    );
    const points =
      result.chart.result?.[0]?.indicators.quote[0]?.close.filter(
        (value): value is number => typeof value === "number" && Number.isFinite(value),
      ) ?? [];
    if (points.length < 2) throw new Error("Intraday chart data is unavailable. Try Stocks: List.");
    return {
      symbol: stock.symbol,
      price: stock.price,
      change: stock.change,
      color: stock.icon.tintColor,
      points: points.slice(-120),
    };
  };
  // One unavailable chart must not hide the other favorites. Limit concurrent history requests.
  const charts: Awaited<ReturnType<typeof loadChart>>[] = [];
  for (let i = 0; i < watchlist.length; i += 4) {
    signal.throwIfAborted();
    const batch = await Promise.allSettled(watchlist.slice(i, i + 4).map(loadChart));
    signal.throwIfAborted();
    for (const result of batch) if (result.status === "fulfilled") charts.push(result.value);
  }
  if (watchlist.length && !charts.length) throw new Error("Intraday chart data is unavailable. Try Stocks: List.");
  return charts;
}

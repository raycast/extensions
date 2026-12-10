import { Widget, getPreferenceValues } from "@raycast/api";
import { useCallback, useState } from "react";
import { movementColor } from "../currencies";
import { clearRateApiCache, fetchWatchlistQuotes } from "../rates";
import { ChartRange, RateQuote } from "../types";
import { loadQuoteCurrency, loadWatchlist, saveQuoteCurrency } from "../watchlist-store";
import { RateCardActions, RateItemActions, staleAccessories } from "./rate-actions";
import { useWidgetData } from "./use-widget-data";

const LIVE_REFRESH_INTERVAL_MS = 120_000;

interface CachedCharts {
  quotes: RateQuote[];
  quoteCurrency: string;
  updatedAt: number;
}

export default function RatesChartsWidget() {
  const prefs = getPreferenceValues<Preferences>();
  const prefCurrency = (prefs.baseCurrency || "USD").toUpperCase();
  const chartRange: ChartRange = prefs.chartRange === "7d" ? "7d" : "24h";
  const [currencyOverride, setCurrencyOverride] = useState<string>();

  const { data, error, refresh, isLoading } = useWidgetData<CachedCharts>(
    `rates-charts-v3:${currencyOverride ?? prefCurrency}:${chartRange}`,
    async (signal) => {
      const [assets, quoteCurrency] = await Promise.all([loadWatchlist(), loadQuoteCurrency(prefCurrency)]);
      const quotes = await fetchWatchlistQuotes(assets, quoteCurrency, chartRange, signal);
      return { quotes, quoteCurrency, updatedAt: Date.now() };
    },
    LIVE_REFRESH_INTERVAL_MS,
  );

  const activeCurrency = isLoading
    ? (currencyOverride ?? data?.quoteCurrency ?? prefCurrency)
    : (data?.quoteCurrency ?? currencyOverride ?? prefCurrency);

  const handleSelectCurrency = useCallback(
    async (currency: string) => {
      const saved = await saveQuoteCurrency(currency, prefCurrency);
      clearRateApiCache();
      if (saved === currencyOverride) {
        refresh();
      } else {
        setCurrencyOverride(saved);
      }
    },
    [prefCurrency, currencyOverride, refresh],
  );

  const handleManualRefresh = useCallback(() => {
    clearRateApiCache();
    refresh();
  }, [refresh]);

  const stale = data ? staleAccessories(error, data.updatedAt) : [];

  return (
    <Widget.Charts
      isLoading={isLoading}
      actions={
        <RateCardActions
          quoteCurrency={activeCurrency}
          onSelectCurrency={handleSelectCurrency}
          onRefresh={handleManualRefresh}
        />
      }
    >
      <Widget.EmptyState title="Ratecast" subtitle={error?.message ?? "Add currencies in Manage Watchlist"} />
      {(data?.quotes ?? []).slice(0, 12).map((quote) => {
        const color = movementColor(quote.chartChangePercent);
        const accessories: Widget.Accessory[] = [...stale, { text: quote.formattedPrice }];
        if (quote.formattedChartChange) {
          accessories.push({ text: { value: quote.formattedChartChange, color } });
        }

        return (
          <Widget.Charts.Item
            key={quote.id}
            id={quote.id}
            title={quote.label}
            accessories={accessories}
            color={color}
            points={quote.points}
            actions={
              <RateItemActions
                quote={quote}
                quoteCurrency={activeCurrency}
                onSelectCurrency={handleSelectCurrency}
                onRefresh={handleManualRefresh}
              />
            }
          />
        );
      })}
    </Widget.Charts>
  );
}

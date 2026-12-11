import { Widget, getPreferenceValues } from "@raycast/api";
import { useCallback, useState } from "react";
import { movementColor } from "../currencies";
import { CryptoProviderId, FiatProviderId, normalizeCryptoProvider, normalizeFiatProvider } from "../providers";
import { clearRateApiCache, fetchWatchlistQuotes } from "../rates";
import { ChartRange, RateQuote } from "../types";
import {
  ActiveProviders,
  loadProviders,
  loadQuoteCurrency,
  loadWatchlist,
  saveCryptoProvider,
  saveFiatProvider,
  saveQuoteCurrency,
} from "../watchlist-store";
import { RateCardActions, RateItemActions, staleAccessories, unavailableAccessories } from "./rate-actions";
import { useWidgetData } from "./use-widget-data";

const LIVE_REFRESH_INTERVAL_MS = 120_000;

interface CachedCharts {
  quotes: RateQuote[];
  quoteCurrency: string;
  providers: ActiveProviders;
  updatedAt: number;
}

export default function RatesChartsWidget() {
  const prefs = getPreferenceValues<Preferences>();
  const prefCurrency = (prefs.baseCurrency || "USD").toUpperCase();
  const prefCrypto = normalizeCryptoProvider(prefs.cryptoProvider);
  const prefFiat = normalizeFiatProvider(prefs.fiatProvider);
  const chartRange: ChartRange = prefs.chartRange === "7d" ? "7d" : "24h";
  const [currencyOverride, setCurrencyOverride] = useState<string>();

  const { data, error, refresh, mutate, isLoading } = useWidgetData<CachedCharts>(
    `rates-charts-v4:${currencyOverride ?? prefCurrency}:${chartRange}:${prefCrypto}:${prefFiat}`,
    async (signal) => {
      const [assets, quoteCurrency, providers] = await Promise.all([
        loadWatchlist(),
        loadQuoteCurrency(prefCurrency),
        loadProviders(prefCrypto, prefFiat),
      ]);
      const quotes = await fetchWatchlistQuotes(assets, quoteCurrency, chartRange, signal);
      return { quotes, quoteCurrency, providers, updatedAt: Date.now() };
    },
    LIVE_REFRESH_INTERVAL_MS,
  );

  const activeCurrency = isLoading
    ? (currencyOverride ?? data?.quoteCurrency ?? prefCurrency)
    : (data?.quoteCurrency ?? currencyOverride ?? prefCurrency);
  const activeProviders: ActiveProviders = data?.providers ?? { cryptoProvider: prefCrypto, fiatProvider: prefFiat };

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

  const handleSelectCryptoProvider = useCallback(
    async (provider: CryptoProviderId) => {
      const nextProvider = normalizeCryptoProvider(provider);
      if (data) {
        await mutate(saveCryptoProvider(nextProvider, prefCrypto, prefFiat), {
          optimisticUpdate: (prev) =>
            prev ? { ...prev, providers: { ...prev.providers, cryptoProvider: nextProvider } } : prev,
          shouldRevalidateAfter: false,
        });
      } else {
        await saveCryptoProvider(nextProvider, prefCrypto, prefFiat);
        refresh();
      }
    },
    [prefCrypto, prefFiat, data, mutate, refresh],
  );

  const handleSelectFiatProvider = useCallback(
    async (provider: FiatProviderId) => {
      const nextProvider = normalizeFiatProvider(provider);
      if (data) {
        await mutate(saveFiatProvider(nextProvider, prefCrypto, prefFiat), {
          optimisticUpdate: (prev) =>
            prev ? { ...prev, providers: { ...prev.providers, fiatProvider: nextProvider } } : prev,
          shouldRevalidateAfter: false,
        });
      } else {
        await saveFiatProvider(nextProvider, prefCrypto, prefFiat);
        refresh();
      }
    },
    [prefCrypto, prefFiat, data, mutate, refresh],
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
          providers={activeProviders}
          onSelectCurrency={handleSelectCurrency}
          onSelectCryptoProvider={handleSelectCryptoProvider}
          onSelectFiatProvider={handleSelectFiatProvider}
          onRefresh={handleManualRefresh}
        />
      }
    >
      <Widget.EmptyState title="Ratecast" subtitle={error?.message ?? "Add currencies in Manage Watchlist"} />
      {(data?.quotes ?? []).slice(0, 12).map((quote) => {
        const color = movementColor(quote.chartChangePercent);
        const accessories: Widget.Accessory[] = [
          ...stale,
          ...unavailableAccessories(quote.unavailable, stale),
          { text: quote.formattedPrice },
        ];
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
                providers={activeProviders}
                onSelectCurrency={handleSelectCurrency}
                onSelectCryptoProvider={handleSelectCryptoProvider}
                onSelectFiatProvider={handleSelectFiatProvider}
                onRefresh={handleManualRefresh}
              />
            }
          />
        );
      })}
    </Widget.Charts>
  );
}

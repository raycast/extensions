import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import {
  ALL_CONVERSION_CURRENCIES,
  ConversionCurrency,
  FIAT_CURRENCIES,
  POPULAR_CRYPTOS,
  makeFiatPair,
  movementIcon,
  searchFiatPairs,
} from "./currencies";
import {
  CRYPTO_PROVIDERS,
  CRYPTO_PROVIDER_ENTRIES,
  CryptoProviderId,
  FIAT_PROVIDERS,
  FIAT_PROVIDER_ENTRIES,
  FiatProviderId,
  normalizeCryptoProvider,
  normalizeFiatProvider,
  resolveDestination,
} from "./providers";
import { clearRateApiCache, fetchWatchlistQuotes, searchCryptos } from "./rates";
import { ChartRange, CryptoAsset, FiatPairAsset, RateQuote, WatchlistAsset } from "./types";
import {
  ActiveProviders,
  MAX_WATCHLIST_ITEMS,
  assetLabel,
  loadProviders,
  loadQuoteCurrency,
  loadWatchlist,
  resetWatchlist,
  sameWatchlistAsset,
  saveCryptoProvider,
  saveFiatProvider,
  saveQuoteCurrency,
  saveWatchlist,
} from "./watchlist-store";

type AssetFilter = "all" | "crypto" | "fiat";

function CurrencyPickerView({
  title,
  currentCode,
  currencies,
  onSelect,
}: {
  title: string;
  currentCode: string;
  currencies: ConversionCurrency[];
  onSelect: (code: string) => Promise<void>;
}) {
  const { pop } = useNavigation();

  return (
    <List navigationTitle={title} searchBarPlaceholder="Search currency (USD, BRL, EUR, BTC, SATS)...">
      {currencies.map((currency) => {
        const isCurrent = currency.code === currentCode;
        return (
          <List.Item
            key={currency.code}
            title={currency.code}
            subtitle={currency.name}
            keywords={[currency.code, currency.name]}
            icon={isCurrent ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.BankNote}
            accessories={[
              isCurrent
                ? { tag: { value: "Active", color: Color.Green } }
                : { tag: currency.kind === "crypto" ? "Crypto" : "Fiat" },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={`Convert to ${currency.code}`}
                  icon={Icon.Switch}
                  onAction={async () => {
                    await onSelect(currency.code);
                    pop();
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default function ManageWatchlistCommand() {
  const prefs = getPreferenceValues<Preferences>();
  const prefCurrency = (prefs.baseCurrency || "USD").toUpperCase();
  const prefCrypto = normalizeCryptoProvider(prefs.cryptoProvider);
  const prefFiat = normalizeFiatProvider(prefs.fiatProvider);
  const chartRange: ChartRange = prefs.chartRange === "7d" ? "7d" : "24h";

  const [searchText, setSearchText] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [filter, setFilter] = useState<AssetFilter>("all");

  const {
    data: storedState,
    isLoading: storageLoading,
    mutate: mutateStorage,
  } = usePromise(
    async (defaultCurrency: string, defaultCrypto: CryptoProviderId, defaultFiat: FiatProviderId) => {
      const [assets, quoteCurrency, providers] = await Promise.all([
        loadWatchlist(),
        loadQuoteCurrency(defaultCurrency),
        loadProviders(defaultCrypto, defaultFiat),
      ]);
      return { assets, quoteCurrency, providers };
    },
    [prefCurrency, prefCrypto, prefFiat],
    {
      failureToastOptions: { title: "Could not load saved watchlist" },
    },
  );

  const watchlist = useMemo(() => storedState?.assets ?? [], [storedState]);
  const baseCurrency = storedState?.quoteCurrency ?? prefCurrency;
  const activeProviders: ActiveProviders = useMemo(
    () => storedState?.providers ?? { cryptoProvider: prefCrypto, fiatProvider: prefFiat },
    [storedState, prefCrypto, prefFiat],
  );
  const watchlistLoaded = !storageLoading && storedState !== undefined;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchText.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const inWatchlist = useMemo(
    () => (asset: WatchlistAsset) => watchlist.some((item) => sameWatchlistAsset(item, asset)),
    [watchlist],
  );
  const watchlistKey = useMemo(() => watchlist.map((item) => item.id).join(","), [watchlist]);

  const {
    data: quotes,
    isLoading: quotesLoading,
    revalidate: revalidateQuotes,
  } = usePromise(
    async (_key: string, base: string, range: ChartRange) => {
      const assets = await loadWatchlist();
      return fetchWatchlistQuotes(assets, base, range);
    },
    [watchlistKey, baseCurrency, chartRange],
    {
      execute: watchlistLoaded && watchlist.length > 0,
      onError: () => {
        // Keep the watchlist interactive even if live prices temporarily fail.
      },
    },
  );

  const quoteById = useMemo(() => {
    const map = new Map<string, RateQuote>();
    for (const quote of quotes ?? []) {
      map.set(quote.id, quote);
    }
    return map;
  }, [quotes]);

  const {
    data: remoteCryptos,
    isLoading: cryptoSearchLoading,
    error: cryptoSearchError,
    revalidate: revalidateCryptoSearch,
  } = usePromise(async (query: string): Promise<CryptoAsset[]> => searchCryptos(query), [debouncedQuery], {
    execute: debouncedQuery.length > 0 && filter !== "fiat",
    failureToastOptions: { title: "Crypto search unavailable" },
  });

  const fiatResults = useMemo(
    () => (filter === "crypto" ? [] : searchFiatPairs(searchText, baseCurrency)),
    [searchText, baseCurrency, filter],
  );

  const cryptoResults = useMemo(() => {
    if (filter === "fiat") return [];
    if (!debouncedQuery) {
      return POPULAR_CRYPTOS.filter((coin) => !inWatchlist(coin));
    }
    return remoteCryptos ?? [];
  }, [filter, debouncedQuery, remoteCryptos, inWatchlist]);

  const fiatPickerCurrencies = useMemo(
    () => FIAT_CURRENCIES.map((currency): ConversionCurrency => ({ ...currency, kind: "fiat" })),
    [],
  );

  async function persistWatchlist(next: WatchlistAsset[], toastTitle?: string) {
    const saved = await saveWatchlist(next);
    clearRateApiCache();
    await mutateStorage(Promise.resolve({ assets: saved, quoteCurrency: baseCurrency, providers: activeProviders }), {
      optimisticUpdate: () => ({ assets: saved, quoteCurrency: baseCurrency, providers: activeProviders }),
      shouldRevalidateAfter: false,
    });
    if (toastTitle) {
      await showToast({ style: Toast.Style.Success, title: toastTitle });
    }
  }

  async function handleSelectBaseCurrency(currency: string) {
    const saved = await saveQuoteCurrency(currency, prefCurrency);
    clearRateApiCache();
    await mutateStorage(Promise.resolve({ assets: watchlist, quoteCurrency: saved, providers: activeProviders }), {
      optimisticUpdate: () => ({ assets: watchlist, quoteCurrency: saved, providers: activeProviders }),
      shouldRevalidateAfter: false,
    });
    await showToast({ style: Toast.Style.Success, title: `Converting to ${saved}` });
  }

  async function handleSelectCryptoProvider(provider: CryptoProviderId) {
    const saved = await saveCryptoProvider(provider, prefCrypto, prefFiat);
    await mutateStorage(Promise.resolve({ assets: watchlist, quoteCurrency: baseCurrency, providers: saved }), {
      optimisticUpdate: () => ({ assets: watchlist, quoteCurrency: baseCurrency, providers: saved }),
      shouldRevalidateAfter: false,
    });
    await showToast({
      style: Toast.Style.Success,
      title: `Default crypto provider: ${CRYPTO_PROVIDERS[saved.cryptoProvider].title}`,
    });
  }

  async function handleSelectFiatProvider(provider: FiatProviderId) {
    const saved = await saveFiatProvider(provider, prefCrypto, prefFiat);
    await mutateStorage(Promise.resolve({ assets: watchlist, quoteCurrency: baseCurrency, providers: saved }), {
      optimisticUpdate: () => ({ assets: watchlist, quoteCurrency: baseCurrency, providers: saved }),
      shouldRevalidateAfter: false,
    });
    await showToast({
      style: Toast.Style.Success,
      title: `Default fiat provider: ${FIAT_PROVIDERS[saved.fiatProvider].title}`,
    });
  }

  async function addAsset(asset: WatchlistAsset) {
    if (inWatchlist(asset)) {
      await showToast({ style: Toast.Style.Animated, title: `${assetLabel(asset)} is already in your watchlist` });
      return;
    }
    if (watchlist.length >= MAX_WATCHLIST_ITEMS) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Watchlist limit reached (${MAX_WATCHLIST_ITEMS})`,
        message: "Remove a currency before adding another.",
      });
      return;
    }
    await persistWatchlist([...watchlist, asset], `Added ${assetLabel(asset)}`);
  }

  async function removeAsset(asset: WatchlistAsset) {
    await persistWatchlist(
      watchlist.filter((item) => !sameWatchlistAsset(item, asset)),
      `Removed ${assetLabel(asset)}`,
    );
  }

  async function replaceFiatPair(index: number, nextPair: FiatPairAsset) {
    const next = [...watchlist];
    next[index] = nextPair;
    await persistWatchlist(next, `Updated to ${assetLabel(nextPair)}`);
  }

  async function moveAsset(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= watchlist.length) return;
    const next = [...watchlist];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    await persistWatchlist(next);
  }

  async function handleReset() {
    const confirmed = await confirmAlert({
      title: "Reset Watchlist?",
      message: "This replaces your current watchlist with Bitcoin (BTC) and Ethereum (ETH).",
      primaryAction: {
        title: "Reset Watchlist",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!confirmed) return;

    const defaults = await resetWatchlist();
    clearRateApiCache();
    await mutateStorage(
      Promise.resolve({ assets: defaults, quoteCurrency: baseCurrency, providers: activeProviders }),
      {
        optimisticUpdate: () => ({ assets: defaults, quoteCurrency: baseCurrency, providers: activeProviders }),
        shouldRevalidateAfter: false,
      },
    );
    await showToast({ style: Toast.Style.Success, title: "Reset watchlist to BTC & ETH" });
  }

  const switchConversionCurrencyAction = (
    <Action.Push
      title={`Switch Conversion Currency (${baseCurrency})`}
      icon={Icon.Switch}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "b" },
        Windows: { modifiers: ["ctrl", "shift"], key: "b" },
      }}
      target={
        <CurrencyPickerView
          title="Conversion Currency"
          currentCode={baseCurrency}
          currencies={ALL_CONVERSION_CURRENCIES}
          onSelect={handleSelectBaseCurrency}
        />
      }
    />
  );

  const isSearching = searchText.trim().length > 0;
  const visibleWatchlist = useMemo(() => {
    if (filter === "all") return watchlist;
    return watchlist.filter((asset) => asset.kind === filter);
  }, [watchlist, filter]);

  const showSearchErrorEmptyView =
    isSearching && Boolean(cryptoSearchError) && cryptoResults.length === 0 && fiatResults.length === 0;

  return (
    <List
      isLoading={!watchlistLoaded || quotesLoading || cryptoSearchLoading}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
      searchBarPlaceholder="Search any crypto (BTC, Solana) or fiat (BRL, EUR/USD)..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Asset Type" value={filter} onChange={(value) => setFilter(value as AssetFilter)}>
          <List.Dropdown.Item title="All Currencies" value="all" />
          <List.Dropdown.Item title="Cryptocurrencies" value="crypto" />
          <List.Dropdown.Item title="Fiat Currencies" value="fiat" />
        </List.Dropdown>
      }
    >
      {!isSearching && (
        <List.Section
          title="Watchlist"
          subtitle={`${watchlist.length}/${MAX_WATCHLIST_ITEMS} · Converting to ${baseCurrency}`}
        >
          {visibleWatchlist.map((asset) => {
            const index = watchlist.findIndex((item) => item.id === asset.id);
            const quote = quoteById.get(asset.id);
            const trend = quote && !quote.unavailable ? movementIcon(quote.changePercent24h) : undefined;
            const accessories: List.Item.Accessory[] = [];
            if (quote?.unavailable) {
              accessories.push({
                icon: { source: Icon.Warning, tintColor: Color.SecondaryText },
                text: quote.formattedPrice,
                tooltip: "Rate temporarily unavailable. Try refreshing.",
              });
            } else if (quote && trend) {
              accessories.push({ text: quote.formattedPrice });
              if (quote.formattedChange24h) {
                accessories.push({
                  tag: {
                    value: quote.formattedChange24h,
                    color: trend.tintColor,
                  },
                });
              }
            } else {
              accessories.push({
                tag: asset.kind === "crypto" ? `Crypto · ${baseCurrency}` : "Fiat",
              });
            }

            return (
              <List.Item
                key={asset.id}
                title={assetLabel(asset)}
                subtitle={asset.name}
                icon={
                  quote?.unavailable ? { source: Icon.Warning, tintColor: Color.SecondaryText } : (trend ?? Icon.Coins)
                }
                accessories={accessories}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section>
                      {quote && !quote.unavailable && (
                        <Action.CopyToClipboard title="Copy Price" content={quote.formattedPrice} />
                      )}
                      {quote &&
                        (() => {
                          const destination = resolveDestination(
                            quote,
                            activeProviders.cryptoProvider,
                            activeProviders.fiatProvider,
                          );
                          return <Action.OpenInBrowser title={destination.title} url={destination.url} />;
                        })()}
                      {quote && (
                        <ActionPanel.Submenu title="Open in Another Provider" icon={Icon.Globe}>
                          {(quote.kind === "crypto"
                            ? CRYPTO_PROVIDER_ENTRIES.filter(([id]) => id !== activeProviders.cryptoProvider)
                            : FIAT_PROVIDER_ENTRIES.filter(([id]) => id !== activeProviders.fiatProvider)
                          ).map(([id, provider]) => (
                            <Action.OpenInBrowser key={id} title={provider.title} url={provider.buildUrl(quote)} />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      {asset.kind === "crypto" ? (
                        <ActionPanel.Submenu
                          title={`Default Crypto Provider (${CRYPTO_PROVIDERS[activeProviders.cryptoProvider].title})`}
                          icon={Icon.Link}
                        >
                          {CRYPTO_PROVIDER_ENTRIES.map(([id, provider]) => (
                            <Action
                              key={id}
                              title={provider.title}
                              icon={
                                id === activeProviders.cryptoProvider
                                  ? { source: Icon.Checkmark, tintColor: Color.Green }
                                  : Icon.Globe
                              }
                              onAction={() => handleSelectCryptoProvider(id)}
                            />
                          ))}
                        </ActionPanel.Submenu>
                      ) : (
                        <ActionPanel.Submenu
                          title={`Default Fiat Provider (${FIAT_PROVIDERS[activeProviders.fiatProvider].title})`}
                          icon={Icon.Link}
                        >
                          {FIAT_PROVIDER_ENTRIES.map(([id, provider]) => (
                            <Action
                              key={id}
                              title={provider.title}
                              icon={
                                id === activeProviders.fiatProvider
                                  ? { source: Icon.Checkmark, tintColor: Color.Green }
                                  : Icon.Globe
                              }
                              onAction={() => handleSelectFiatProvider(id)}
                            />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      {switchConversionCurrencyAction}
                      {asset.kind === "fiat" && (
                        <Action
                          title={`Flip Pair (${asset.to}/${asset.from})`}
                          icon={Icon.ArrowNe}
                          onAction={() => replaceFiatPair(index, makeFiatPair(asset.to, asset.from))}
                        />
                      )}
                      {asset.kind === "fiat" && (
                        <Action.Push
                          title={`Change ${asset.from} Target Currency`}
                          icon={Icon.BankNote}
                          target={
                            <CurrencyPickerView
                              title={`Convert ${asset.from} To`}
                              currentCode={asset.to}
                              currencies={fiatPickerCurrencies.filter((currency) => currency.code !== asset.from)}
                              onSelect={(targetCode) => replaceFiatPair(index, makeFiatPair(asset.from, targetCode))}
                            />
                          }
                        />
                      )}
                      <Action
                        title="Remove from Watchlist"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => removeAsset(asset)}
                      />
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Order">
                      {index > 0 && (
                        <Action
                          title="Move Higher"
                          icon={Icon.ArrowUp}
                          shortcut={Keyboard.Shortcut.Common.MoveUp}
                          onAction={() => moveAsset(index, -1)}
                        />
                      )}
                      {index < watchlist.length - 1 && (
                        <Action
                          title="Move Lower"
                          icon={Icon.ArrowDown}
                          shortcut={Keyboard.Shortcut.Common.MoveDown}
                          onAction={() => moveAsset(index, 1)}
                        />
                      )}
                    </ActionPanel.Section>
                    <ActionPanel.Section title="Watchlist">
                      <Action
                        title="Refresh Prices"
                        icon={Icon.ArrowClockwise}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={() => {
                          clearRateApiCache();
                          void revalidateQuotes();
                        }}
                      />
                      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                      <Action.OpenInBrowser
                        title="Powered by CoinGecko"
                        url="https://www.coingecko.com/en/api"
                        icon={Icon.Globe}
                      />
                      <Action
                        title="Reset to Defaults (BTC & ETH)"
                        icon={Icon.RotateAntiClockwise}
                        style={Action.Style.Destructive}
                        onAction={handleReset}
                      />
                    </ActionPanel.Section>
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {filter !== "fiat" && (
        <List.Section
          title={isSearching ? "Cryptocurrencies" : "Popular Cryptocurrencies"}
          subtitle={
            isSearching ? `Powered by CoinGecko · Converting to ${baseCurrency}` : `Converting to ${baseCurrency}`
          }
        >
          {cryptoResults.map((coin) => {
            const added = inWatchlist(coin);
            return (
              <List.Item
                key={coin.id}
                title={coin.symbol}
                subtitle={coin.name}
                icon={added ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.PlusCircle}
                accessories={added ? [{ tag: { value: "In Watchlist", color: Color.Green } }] : [{ tag: "Crypto" }]}
                actions={
                  <ActionPanel>
                    {added ? (
                      <Action
                        title="Remove from Watchlist"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        onAction={() => removeAsset(coin)}
                      />
                    ) : (
                      <Action title="Add to Watchlist" icon={Icon.Plus} onAction={() => addAsset(coin)} />
                    )}
                    {switchConversionCurrencyAction}
                    <Action.OpenInBrowser
                      title="Powered by CoinGecko"
                      url="https://www.coingecko.com/en/api"
                      icon={Icon.Globe}
                    />
                    <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}

      {filter !== "crypto" && (
        <List.Section title={isSearching ? "Fiat Currency Pairs" : "Popular Fiat Currencies"}>
          {fiatResults
            .filter((pair) => isSearching || !inWatchlist(pair))
            .map((pair) => {
              const added = inWatchlist(pair);
              return (
                <List.Item
                  key={pair.id}
                  title={assetLabel(pair)}
                  subtitle={pair.name}
                  icon={added ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.BankNote}
                  accessories={added ? [{ tag: { value: "In Watchlist", color: Color.Green } }] : [{ tag: "Fiat" }]}
                  actions={
                    <ActionPanel>
                      {added ? (
                        <Action
                          title="Remove from Watchlist"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={() => removeAsset(pair)}
                        />
                      ) : (
                        <Action title="Add to Watchlist" icon={Icon.Plus} onAction={() => addAsset(pair)} />
                      )}
                      {switchConversionCurrencyAction}
                      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
                    </ActionPanel>
                  }
                />
              );
            })}
        </List.Section>
      )}

      {showSearchErrorEmptyView && (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could Not Search Cryptocurrencies"
          description={cryptoSearchError?.message ?? "Check your connection and try again."}
          actions={
            <ActionPanel>
              <Action title="Retry Search" icon={Icon.ArrowClockwise} onAction={revalidateCryptoSearch} />
              {switchConversionCurrencyAction}
            </ActionPanel>
          }
        />
      )}

      {watchlist.length === 0 && !isSearching && (
        <List.EmptyView
          title="Your watchlist is empty"
          description="Search for any cryptocurrency or fiat currency above, or reset to Bitcoin & Ethereum."
          actions={
            <ActionPanel>
              <Action
                title="Reset to Defaults (BTC & ETH)"
                icon={Icon.RotateAntiClockwise}
                style={Action.Style.Destructive}
                onAction={handleReset}
              />
              {switchConversionCurrencyAction}
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

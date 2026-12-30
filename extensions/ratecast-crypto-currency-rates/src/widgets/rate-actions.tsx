import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { QUICK_CONVERSION_CURRENCIES } from "../currencies";
import {
  CRYPTO_PROVIDERS,
  CRYPTO_PROVIDER_ENTRIES,
  CryptoProviderId,
  FIAT_PROVIDERS,
  FIAT_PROVIDER_ENTRIES,
  FiatProviderId,
  resolveDestination,
} from "../providers";
import { RateQuote } from "../types";
import { ActiveProviders } from "../watchlist-store";

async function openWatchlist() {
  try {
    await launchCommand({ name: "watchlist", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Could not open Manage Watchlist" });
  }
}

function ConversionCurrencySubmenu({
  quoteCurrency,
  onSelectCurrency,
}: {
  quoteCurrency: string;
  onSelectCurrency: (currency: string) => void | Promise<void>;
}) {
  return (
    <ActionPanel.Submenu title={`Conversion Currency (${quoteCurrency})`} icon={Icon.Switch}>
      {QUICK_CONVERSION_CURRENCIES.map((currency) => (
        <Action
          key={currency.code}
          title={`${currency.code} — ${currency.name}`}
          icon={
            currency.code === quoteCurrency
              ? { source: Icon.Checkmark, tintColor: Color.Green }
              : currency.kind === "crypto"
                ? Icon.Coins
                : Icon.BankNote
          }
          onAction={() => onSelectCurrency(currency.code)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

function DefaultCryptoProviderSubmenu({
  cryptoProvider,
  onSelect,
}: {
  cryptoProvider: CryptoProviderId;
  onSelect: (provider: CryptoProviderId) => void | Promise<void>;
}) {
  return (
    <ActionPanel.Submenu title={`Default Crypto Provider (${CRYPTO_PROVIDERS[cryptoProvider].title})`} icon={Icon.Link}>
      {CRYPTO_PROVIDER_ENTRIES.map(([id, provider]) => (
        <Action
          key={id}
          title={provider.title}
          icon={id === cryptoProvider ? { source: Icon.Checkmark, tintColor: Color.Green } : Icon.Globe}
          onAction={() => onSelect(id)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

function DefaultFiatProviderSubmenu({
  fiatProvider,
  onSelect,
}: {
  fiatProvider: FiatProviderId;
  onSelect: (provider: FiatProviderId) => void | Promise<void>;
}) {
  return (
    <ActionPanel.Submenu title={`Default Fiat Provider (${FIAT_PROVIDERS[fiatProvider].title})`} icon={Icon.Link}>
      {FIAT_PROVIDER_ENTRIES.map(([id, provider]) => (
        <Action
          key={id}
          title={provider.title}
          icon={id === fiatProvider ? { source: Icon.Checkmark, tintColor: Color.Green } : Icon.Globe}
          onAction={() => onSelect(id)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

export function RateCardActions({
  quoteCurrency,
  providers,
  onSelectCurrency,
  onSelectCryptoProvider,
  onSelectFiatProvider,
  onRefresh,
}: {
  quoteCurrency: string;
  providers: ActiveProviders;
  onSelectCurrency: (currency: string) => void | Promise<void>;
  onSelectCryptoProvider: (provider: CryptoProviderId) => void | Promise<void>;
  onSelectFiatProvider: (provider: FiatProviderId) => void | Promise<void>;
  onRefresh: () => void;
}) {
  return (
    <ActionPanel>
      <Action title="Manage Watchlist" icon={Icon.List} onAction={openWatchlist} />
      <ConversionCurrencySubmenu quoteCurrency={quoteCurrency} onSelectCurrency={onSelectCurrency} />
      <DefaultCryptoProviderSubmenu cryptoProvider={providers.cryptoProvider} onSelect={onSelectCryptoProvider} />
      <DefaultFiatProviderSubmenu fiatProvider={providers.fiatProvider} onSelect={onSelectFiatProvider} />
      <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={onRefresh} />
      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function RateItemActions({
  quote,
  quoteCurrency,
  providers,
  onSelectCurrency,
  onSelectCryptoProvider,
  onSelectFiatProvider,
  onRefresh,
}: {
  quote: RateQuote;
  quoteCurrency: string;
  providers: ActiveProviders;
  onSelectCurrency: (currency: string) => void | Promise<void>;
  onSelectCryptoProvider: (provider: CryptoProviderId) => void | Promise<void>;
  onSelectFiatProvider: (provider: FiatProviderId) => void | Promise<void>;
  onRefresh: () => void;
}) {
  const primary = resolveDestination(quote, providers.cryptoProvider, providers.fiatProvider);
  const otherProviders =
    quote.kind === "crypto"
      ? CRYPTO_PROVIDER_ENTRIES.filter(([id]) => id !== providers.cryptoProvider)
      : FIAT_PROVIDER_ENTRIES.filter(([id]) => id !== providers.fiatProvider);
  const changeSuffix = quote.formattedChange24h ? ` (${quote.formattedChange24h})` : "";

  return (
    <ActionPanel>
      <Action.OpenInBrowser title={primary.title} url={primary.url} />
      {!quote.unavailable && <Action.CopyToClipboard title="Copy Price" content={quote.formattedPrice} />}
      {!quote.unavailable && (
        <Action.CopyToClipboard
          title="Copy Summary"
          content={`${quote.label}: ${quote.formattedPrice}${changeSuffix}`}
        />
      )}
      <ActionPanel.Submenu title="Open in Another Provider" icon={Icon.Globe}>
        {otherProviders.map(([id, provider]) => (
          <Action.OpenInBrowser key={id} title={provider.title} url={provider.buildUrl(quote)} />
        ))}
      </ActionPanel.Submenu>
      {quote.kind === "crypto" ? (
        <DefaultCryptoProviderSubmenu cryptoProvider={providers.cryptoProvider} onSelect={onSelectCryptoProvider} />
      ) : (
        <DefaultFiatProviderSubmenu fiatProvider={providers.fiatProvider} onSelect={onSelectFiatProvider} />
      )}
      <ConversionCurrencySubmenu quoteCurrency={quoteCurrency} onSelectCurrency={onSelectCurrency} />
      <Action title="Manage Watchlist" icon={Icon.List} onAction={openWatchlist} />
      <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={onRefresh} />
      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function staleAccessories(error: Error | undefined, updatedAt: number): Widget.Accessory[] {
  if (!error) return [];
  const time = new Date(updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return [
    {
      icon: { source: Icon.Warning, tintColor: Color.SecondaryText },
      tooltip: `Couldn't refresh (${error.message}). Prices from ${time}.`,
    },
  ];
}

export function unavailableAccessories(
  unavailable: boolean | undefined,
  stale: Widget.Accessory[],
): Widget.Accessory[] {
  if (!unavailable || stale.length > 0) return [];
  return [
    {
      icon: { source: Icon.Warning, tintColor: Color.SecondaryText },
      tooltip: "Rate temporarily unavailable. Try refreshing.",
    },
  ];
}

import {
  Action,
  ActionPanel,
  Color,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { QUICK_CONVERSION_CURRENCIES } from "../currencies";
import { CRYPTO_PROVIDERS, FIAT_PROVIDERS, resolveDestination } from "../providers";
import { RateQuote } from "../types";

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
          icon={currency.code === quoteCurrency ? { source: Icon.Checkmark, tintColor: Color.Green } : undefined}
          onAction={() => onSelectCurrency(currency.code)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}

export function RateCardActions({
  quoteCurrency,
  onSelectCurrency,
  onRefresh,
}: {
  quoteCurrency: string;
  onSelectCurrency: (currency: string) => void | Promise<void>;
  onRefresh: () => void;
}) {
  return (
    <ActionPanel>
      <Action title="Manage Watchlist" icon={Icon.List} onAction={openWatchlist} />
      <ConversionCurrencySubmenu quoteCurrency={quoteCurrency} onSelectCurrency={onSelectCurrency} />
      <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={onRefresh} />
      <Action title="Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel>
  );
}

export function RateItemActions({
  quote,
  quoteCurrency,
  onSelectCurrency,
  onRefresh,
}: {
  quote: RateQuote;
  quoteCurrency: string;
  onSelectCurrency: (currency: string) => void | Promise<void>;
  onRefresh: () => void;
}) {
  const prefs = getPreferenceValues<Preferences>();
  const primary = resolveDestination(quote, prefs.cryptoProvider, prefs.fiatProvider);
  const providers = quote.kind === "crypto" ? Object.values(CRYPTO_PROVIDERS) : Object.values(FIAT_PROVIDERS);
  const changeSuffix = quote.formattedChange24h ? ` (${quote.formattedChange24h})` : "";

  return (
    <ActionPanel>
      <Action.OpenInBrowser title={primary.title} url={primary.url} />
      <Action.CopyToClipboard title="Copy Price" content={quote.formattedPrice} />
      <Action.CopyToClipboard title="Copy Summary" content={`${quote.label}: ${quote.formattedPrice}${changeSuffix}`} />
      <ActionPanel.Submenu title="Open in Another Provider" icon={Icon.Globe}>
        {providers.map((provider) => (
          <Action.OpenInBrowser key={provider.title} title={provider.title} url={provider.buildUrl(quote)} />
        ))}
      </ActionPanel.Submenu>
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

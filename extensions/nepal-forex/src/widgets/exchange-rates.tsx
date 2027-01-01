import { Action, ActionPanel, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useRateSheet } from "../hooks/use-rate-sheet";
import { BANK_NAME, BANK_WEBSITE } from "../lib/nrb";
import { rateHover } from "../lib/convert";
import { currencyIcon, formatRate } from "../lib/currency";
import { ratesOfLabel } from "../lib/dates";
import { openConverter } from "../lib/launch";
import { parseCodeList } from "../lib/preferences";
import { Rate } from "../lib/types";

const MAX_ITEMS = 12;

/** Short enough for the narrowest card: `Rs 191.37`, or `Rs 191.37 / 192.16` for buying / selling. */
function subtitle(rate: Rate): Widget.Text {
  return `Rs ${formatRate(rate.buy)} / ${formatRate(rate.sell)}`;
}

/** `JPY 10` when the rate is quoted for more than one unit, else `JPY`. */
function title(rate: Rate): string {
  return rate.unit > 1 ? `${rate.code} ${rate.unit}` : rate.code;
}

const DEFAULT_CODES = ["USD", "EUR", "GBP", "AUD", "SGD", "JPY"];

export default function ExchangeRatesWidget() {
  const prefs = getPreferenceValues<Preferences.Widgets.ExchangeRates>();
  // Rows follow the order typed in Currencies; an empty field falls back to the default list.
  const typed = parseCodeList(prefs.currencies);
  const codes = typed.length > 0 ? typed : DEFAULT_CODES;

  const { sheet, rates, published, isLoading, error, revalidate } = useRateSheet({ silent: true });

  const shown = codes
    .map((code) => rates.get(code))
    .filter((r): r is Rate => Boolean(r))
    .slice(0, MAX_ITEMS);

  const ratesOf = ratesOfLabel(published);
  const openConverterFor = (code?: string) => openConverter(code ? { currency: code } : undefined);

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Convert Currency" icon={Icon.Calculator} onAction={() => openConverterFor()} />
          <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action.OpenInBrowser title={`Open ${BANK_NAME} Website`} url={BANK_WEBSITE} />
          <Action title="Configure Widget" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState
        title={error ? `${BANK_NAME} rates unavailable` : sheet ? "No matching currencies" : "Loading rates"}
        subtitle={
          error
            ? error.message
            : sheet
              ? `${BANK_NAME} doesn't publish ${codes.join(", ")}. Enter other currency codes in the widget settings.`
              : `Fetching the latest ${BANK_NAME} rates.`
        }
      />
      {shown.map((rate) => (
        <Widget.List.Item
          key={rate.code}
          id={rate.code}
          icon={{
            value: currencyIcon(rate.code),
            tooltip: [rateHover(rate), ratesOf].filter(Boolean).join("\n"),
          }}
          title={title(rate)}
          subtitle={subtitle(rate)}
          actions={
            <ActionPanel>
              <Action
                title={`Convert ${rate.code}`}
                icon={Icon.Calculator}
                onAction={() => openConverterFor(rate.code)}
              />
              <Action.CopyToClipboard title="Copy Buying Rate" content={String(rate.buy)} />
              <Action.CopyToClipboard title="Copy Selling Rate" content={String(rate.sell)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  openExtensionPreferences,
  Widget,
} from "@raycast/api";
import { useRateSheet } from "../hooks/use-rate-sheet";
import { BANKS } from "../lib/banks";
import { buyLabel, rateHover } from "../lib/convert";
import { currencyIcon, formatRate } from "../lib/currency";
import { parseCodeList } from "../lib/preferences";
import { BankId, Rate } from "../lib/types";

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
  // Always Nepal Rastra Bank's official rates, whatever Rate Source is set to. NRB has no below-50 rate.
  const bank: BankId = "NRB";
  const prefs = getPreferenceValues<Preferences.Widgets.ExchangeRates>();
  // Rows follow the order typed in Currencies; an empty field falls back to the default list.
  const typed = parseCodeList(prefs.currencies);
  const codes = typed.length > 0 ? typed : DEFAULT_CODES;
  const bankInfo = BANKS[bank];

  const { sheet, rates, isLoading, error, revalidate } = useRateSheet(bank, { silent: true });

  const shown = codes
    .map((code) => rates.get(code))
    .filter((r): r is Rate => Boolean(r))
    .slice(0, MAX_ITEMS);

  const openConverter = (code?: string) =>
    launchCommand({
      name: "convert-currency",
      type: LaunchType.UserInitiated,
      context: code ? { currency: code } : undefined,
    });

  return (
    <Widget.List
      isLoading={isLoading && !sheet}
      layout="rows"
      actions={
        <ActionPanel>
          <Action title="Convert Currency" icon={Icon.Calculator} onAction={() => openConverter()} />
          <Action title="Refresh Rates" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action.OpenInBrowser title={`Open ${bankInfo.name} Website`} url={bankInfo.website} />
          <Action title="Configure Widget" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {error && !sheet ? (
        <Widget.EmptyState title={`${bankInfo.name} rates unavailable`} subtitle={error.message} />
      ) : sheet && shown.length === 0 ? (
        <Widget.EmptyState
          title="No matching currencies"
          subtitle={`${bankInfo.name} doesn't publish ${codes.join(", ")}. Enter other currency codes in the widget settings.`}
        />
      ) : null}
      {shown.map((rate) => (
        <Widget.List.Item
          key={rate.code}
          id={rate.code}
          icon={{ value: currencyIcon(rate.code), tooltip: rateHover(rate, false) }}
          title={title(rate)}
          subtitle={subtitle(rate)}
          actions={
            <ActionPanel>
              <Action title={`Convert ${rate.code}`} icon={Icon.Calculator} onAction={() => openConverter(rate.code)} />
              <Action.CopyToClipboard title={`Copy ${buyLabel(rate)} Rate`} content={String(rate.buy)} />
              <Action.CopyToClipboard title="Copy Selling Rate" content={String(rate.sell)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}

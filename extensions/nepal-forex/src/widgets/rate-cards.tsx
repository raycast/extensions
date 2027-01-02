import { Action, ActionPanel, getPreferenceValues, Icon, openExtensionPreferences, Widget } from "@raycast/api";
import { useRateSheet } from "../hooks/use-rate-sheet";
import { BANK_NAME, BANK_WEBSITE } from "../lib/nrb";
import { rateHover } from "../lib/convert";
import { formatRate, inNrbOrder } from "../lib/currency";
import { openConverter } from "../lib/launch";
import { ratesOfLabel } from "../lib/dates";
import { parseCodeList, primaryCurrency } from "../lib/preferences";
import { Rate } from "../lib/types";

const MAX_ITEMS = 12;
// Used when Currencies is left empty (matches the field placeholder).
const DEFAULT_CODES = ["USD", "EUR", "GBP", "AUD"];

/** `GBP Buying`, or `JPY 10 Buying` when quoted for more than one unit. */
function cardTitle(rate: Rate): string {
  const code = rate.unit > 1 ? `${rate.code} ${rate.unit}` : rate.code;
  return `${code} → NPR`;
}

/** One big rate per card, like a stats tile: `Rs 191.37` over `GBP Buying`. Hover shows buying and selling. */
export default function RateCardsWidget() {
  const currency = primaryCurrency();
  const prefs = getPreferenceValues<Preferences.Widgets.RateCards>();

  const { sheet, rates, published, isLoading, error, revalidate } = useRateSheet({ silent: true });

  const typed = parseCodeList(prefs.currencies);
  const wanted = typed.length > 0 ? typed : DEFAULT_CODES;
  const listed = inNrbOrder(wanted.map((code) => ({ code }))).map(({ code }) => code);
  const codes = [...new Set([currency, ...listed])];
  const cards = codes
    .map((code) => rates.get(code))
    .filter((r): r is Rate => Boolean(r))
    .slice(0, MAX_ITEMS);

  // Nothing is published on holidays, so only flag rates older than a day as stale.
  const stale = (published?.ageDays ?? 0) > 1;
  const ratesOf = ratesOfLabel(published);
  const openConverterFor = (code?: string) => openConverter(code ? { currency: code } : undefined);

  return (
    <Widget.Stats
      isLoading={isLoading}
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
              ? `${BANK_NAME} doesn't publish these currencies. Enter other currency codes in the widget settings.`
              : `Fetching the latest ${BANK_NAME} rates.`
        }
      />
      {cards.map((rate) => (
        <Widget.Stats.Item
          key={rate.code}
          id={rate.code}
          title={cardTitle(rate)}
          value={`Rs ${formatRate(rate.buy)}`}
          isStale={stale}
          tooltip={[rateHover(rate), ratesOf].filter(Boolean).join("\n")}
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
    </Widget.Stats>
  );
}

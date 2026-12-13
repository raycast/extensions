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
import { formatRate, inNrbOrder } from "../lib/currency";
import { commonPreferences, parseCodeList } from "../lib/preferences";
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
  const { bank, currency, smallNote } = commonPreferences();
  // Below-50 rate on hover only with Small Notes on and a bank that allows it.
  const showSmall = smallNote && BANKS[bank].smallNotes;
  const prefs = getPreferenceValues<Preferences.Widgets.RateCards>();
  const bankInfo = BANKS[bank];

  const { sheet, rates, published, isLoading, error, revalidate } = useRateSheet(bank, { silent: true });

  const typed = parseCodeList(prefs.currencies);
  const wanted = typed.length > 0 ? typed : DEFAULT_CODES;
  const listed = inNrbOrder(wanted.map((code) => ({ code }))).map(({ code }) => code);
  const codes = [...new Set([currency, ...listed])];
  const cards = codes
    .map((code) => rates.get(code))
    .filter((r): r is Rate => Boolean(r))
    .slice(0, MAX_ITEMS);

  // Banks skip weekends and holidays, so only flag rates older than a day as stale.
  const stale = (published?.ageDays ?? 0) > 1;
  const openConverter = (code?: string) =>
    launchCommand({
      name: "convert-currency",
      type: LaunchType.UserInitiated,
      context: code ? { currency: code } : undefined,
    });

  return (
    <Widget.Stats
      isLoading={isLoading && !sheet}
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
      ) : sheet && cards.length === 0 ? (
        <Widget.EmptyState
          title="No matching currencies"
          subtitle={`${bankInfo.name} doesn't publish these currencies. Enter other currency codes in the widget settings.`}
        />
      ) : null}
      {cards.map((rate) => (
        <Widget.Stats.Item
          key={rate.code}
          id={rate.code}
          title={cardTitle(rate)}
          value={`Rs ${formatRate(rate.buy)}`}
          isStale={stale}
          tooltip={rateHover(rate, showSmall)}
          actions={
            <ActionPanel>
              <Action title={`Convert ${rate.code}`} icon={Icon.Calculator} onAction={() => openConverter(rate.code)} />
              <Action.CopyToClipboard title={`Copy ${buyLabel(rate)} Rate`} content={String(rate.buy)} />
              <Action.CopyToClipboard title="Copy Selling Rate" content={String(rate.sell)} />
            </ActionPanel>
          }
        />
      ))}
    </Widget.Stats>
  );
}

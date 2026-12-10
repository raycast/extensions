// The Favorites widget in Root Search: each favorite's price, change and today's line.
// Before anything is pinned it shows the major indices, so the card is never blank.
import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  Widget,
  getPreferenceValues,
  launchCommand,
  showToast,
  Toast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { changeColor } from "../lib/colors";
import { loadFavorites } from "../lib/favorites";
import { formatChange, formatNumber } from "../lib/format";
import { Line, fetchLines } from "../lib/quotes";
import { readerLanguage } from "../lib/search";
import { INDICES, Instrument, forexPair, instrumentCurrency, quotePageUrl } from "../lib/symbols";

/** A card shows at most twelve charts. */
const WIDGET_LIMIT = 12;
const STARTER_INDICES = ["^GSPC", "^IXIC", "^HSI", "000001.SS", "^N225"];
const SYSTEM_LOCALE = Intl.DateTimeFormat().resolvedOptions().locale;
const PULSE_FOR_MAC_URL = "https://www.pulseticker.app/?utm_source=raycast&utm_medium=extension&utm_content=widget";

function starterList(): Instrument[] {
  const language = readerLanguage(
    getPreferenceValues<ExtensionPreferences>().nameLanguage ?? "auto",
    "",
    SYSTEM_LOCALE,
  );
  const indices = STARTER_INDICES.flatMap((symbol) => {
    const entry = INDICES.find((index) => index.symbol === symbol);
    return entry
      ? [{ symbol, market: "index" as const, kind: "index" as const, name: entry.names[language], exchange: null }]
      : [];
  });
  return [...indices, { symbol: "BTC/USDT", market: "crypto", kind: "crypto", name: "BTC/USDT", exchange: "Binance" }];
}

async function loadCard(): Promise<{ instruments: Instrument[]; pinned: boolean; lines: Record<string, Line> }> {
  const favorites = (await loadFavorites()).slice(0, WIDGET_LIMIT);
  const instruments = favorites.length ? favorites : starterList();
  const { lines } = await fetchLines(instruments.map((instrument) => instrument.symbol));
  return { instruments, pinned: favorites.length > 0, lines };
}

/** Tickers for most stocks; names where the ticker is a number or a wire code; pairs as USD/CNY. */
function chartTitle(instrument: Instrument): string {
  const pair = instrument.kind === "fx" ? forexPair(instrument.symbol) : null;
  if (pair) return `${pair.base}/${pair.quote}`;
  return instrument.kind === "index" || instrument.kind === "metal" || /^\d/.test(instrument.symbol)
    ? instrument.name
    : instrument.symbol;
}

async function openSearch() {
  try {
    await launchCommand({ name: "search-symbol", type: LaunchType.UserInitiated });
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Could not open Search Quotes", message: String(error) });
  }
}

export default function Favorites() {
  const { data, isLoading, error, revalidate } = useCachedPromise(loadCard, [], { keepPreviousData: true });

  const cardActions = (
    <ActionPanel>
      <Action
        title={data?.pinned === false ? "Add Favorites in Search Quotes" : "Open Search Quotes"}
        icon={Icon.MagnifyingGlass}
        onAction={openSearch}
      />
      <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
      <Action.OpenInBrowser title="Get Pulse for Mac" icon={Icon.Download} url={PULSE_FOR_MAC_URL} />
    </ActionPanel>
  );

  return (
    <Widget.Charts isLoading={isLoading} actions={cardActions}>
      <Widget.EmptyState
        title={error ? "Prices unavailable" : "No favorites yet"}
        subtitle={error ? error.message : "Press ⌘⇧P on a symbol in Search Quotes to pin it"}
      />
      {(data?.instruments ?? []).map((instrument) => {
        const line = data?.lines[instrument.symbol];
        const color = changeColor(line?.changePercent, instrument);
        const currency = line?.currency ?? instrumentCurrency(instrument);
        return (
          <Widget.Charts.Item
            key={instrument.symbol}
            id={instrument.symbol}
            title={chartTitle(instrument)}
            accessories={[
              { text: line ? formatNumber(line.price, currency) : "—" },
              { text: { value: formatChange(line?.changePercent), color } },
            ]}
            color={color}
            points={(line?.series ?? []).map((point) => ({ time: point.time, value: point.price }))}
            referenceLine={line?.previousClose ?? undefined}
            start={line?.window?.[0]}
            end={line?.window?.[1]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Quote" url={quotePageUrl(instrument.symbol)} />
                <Action title="Open Search Quotes" icon={Icon.MagnifyingGlass} onAction={openSearch} />
                <Action.CopyToClipboard title="Copy Symbol" content={instrument.symbol} />
                <Action.OpenInBrowser title="Get Pulse for Mac" icon={Icon.Download} url={PULSE_FOR_MAC_URL} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Charts>
  );
}

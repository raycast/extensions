import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { CardActions } from "../lib/actions";
import { formatNpr, formatPct, formatPrice, stockUrl } from "../lib/nepse";
import { useLiveMarket } from "../lib/use-live-market";

type Prefs = { list?: "gainers" | "losers" | "turnover" };

const LABELS = { gainers: "Top Gainers", losers: "Top Losers", turnover: "Top Turnover" } as const;

export default function TopMovers() {
  const { list = "gainers" } = getPreferenceValues<Prefs>();
  const { data, isLoading, error, revalidate } = useLiveMarket();

  const movers = list === "losers" ? data?.losers : list === "turnover" ? data?.turnoverLeaders : data?.gainers;

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={<CardActions onReload={revalidate} />}>
      {error && !data ? (
        <Widget.EmptyState title={`Couldn't load ${LABELS[list]}`} subtitle={error.message} />
      ) : (
        <Widget.EmptyState title={`No ${LABELS[list].toLowerCase()} yet`} />
      )}
      {movers?.slice(0, 12).map((m) => {
        const color = m.percentChange > 0 ? Color.Green : m.percentChange < 0 ? Color.Red : Color.SecondaryText;
        return (
          <Widget.List.Item
            key={m.symbol}
            id={m.symbol}
            title={m.symbol}
            subtitle={formatPrice(m.ltp)}
            icon={{
              value: { source: m.percentChange >= 0 ? Icon.ArrowUp : Icon.ArrowDown, tintColor: color },
              tooltip: m.name,
            }}
            accessories={[
              list === "turnover" && m.turnover !== undefined
                ? { text: `Rs ${formatNpr(m.turnover)}`, tooltip: `Turnover · ${formatPct(m.percentChange)}` }
                : { text: { value: formatPct(m.percentChange), color } },
            ]}
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title={`Open ${m.symbol}`} url={stockUrl(m.symbol)} />
                <Action.CopyToClipboard title="Copy Symbol" content={m.symbol} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}

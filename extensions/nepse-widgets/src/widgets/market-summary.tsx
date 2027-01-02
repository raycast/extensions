import { Color, Widget } from "@raycast/api";
import { CardActions } from "../lib/actions";
import { formatNpr, formatPct, formatPrice } from "../lib/nepse";
import { useLiveMarket } from "../lib/use-live-market";

export default function MarketSummary() {
  const { data, isLoading, error, revalidate } = useLiveMarket();

  const find = (prefix: string) => data?.summary.find((s) => s.label.toLowerCase().startsWith(prefix))?.value;
  const turnover = find("total turnover") ?? data?.nepse.turnover;
  const shares = find("total traded shares");
  const transactions = find("total transaction");
  const scrips = find("total scrips");

  const breadth = data
    ? {
        advances: data.stocks.filter((s) => s.percentChange > 0).length,
        declines: data.stocks.filter((s) => s.percentChange < 0).length,
      }
    : undefined;

  return (
    <Widget.Stats isLoading={isLoading} actions={<CardActions onReload={revalidate} />}>
      {error && !data ? (
        <Widget.EmptyState title="Couldn't load market summary" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No market data yet" />
      )}
      {data && (
        <Widget.Stats.Item
          id="nepse"
          title={data.isMarketOpen ? "NEPSE · Live" : "NEPSE · Closed"}
          value={formatPrice(data.nepse.value)}
          color={data.nepse.percentChange >= 0 ? Color.Green : Color.Red}
          tooltip={`${formatPct(data.nepse.percentChange)} · as of ${data.asOf}`}
        />
      )}
      {turnover !== undefined && <Widget.Stats.Item id="turnover" title="Turnover (Rs)" value={formatNpr(turnover)} />}
      {breadth && (
        <Widget.Stats.Item
          id="breadth"
          title="Advance / Decline"
          value={`${breadth.advances} / ${breadth.declines}`}
          fraction={breadth.advances / Math.max(1, breadth.advances + breadth.declines)}
          color={Color.Green}
          tooltip="Stocks up vs. stocks down today"
        />
      )}
      {shares !== undefined && <Widget.Stats.Item id="shares" title="Traded Shares" value={formatNpr(shares)} />}
      {transactions !== undefined && (
        <Widget.Stats.Item id="transactions" title="Transactions" value={transactions.toLocaleString("en-IN")} />
      )}
      {scrips !== undefined && <Widget.Stats.Item id="scrips" title="Scrips Traded" value={String(scrips)} />}
    </Widget.Stats>
  );
}

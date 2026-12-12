import { Color, Icon, Widget } from "@raycast/api";
import { CardActions } from "../lib/actions";
import { formatNpr, formatPct, formatPrice } from "../lib/nepse";
import { useLiveMarket } from "../lib/use-live-market";

export default function SectorIndices() {
  const { data, isLoading, error, revalidate } = useLiveMarket();

  // Biggest moves first, so narrow cards keep the most interesting sectors.
  const indices = [...(data?.indices ?? [])]
    .sort((a, b) => Math.abs(b.percentChange) - Math.abs(a.percentChange))
    .slice(0, 12);

  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={<CardActions onReload={revalidate} />}>
      {error && !data ? (
        <Widget.EmptyState title="Couldn't load sub-indices" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No sub-index data yet" />
      )}
      {indices.map((i) => {
        const color = i.percentChange > 0 ? Color.Green : i.percentChange < 0 ? Color.Red : Color.SecondaryText;
        return (
          <Widget.List.Item
            key={i.name}
            title={i.name}
            subtitle={formatPrice(i.value)}
            icon={{
              value: { source: i.percentChange >= 0 ? Icon.ArrowUp : Icon.ArrowDown, tintColor: color },
              tooltip: `Turnover Rs ${formatNpr(i.turnover)}`,
            }}
            accessories={[{ text: { value: formatPct(i.percentChange), color } }]}
          />
        );
      })}
    </Widget.List>
  );
}

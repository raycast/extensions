import { Color, Widget } from "@raycast/api";
import { CardActions } from "../lib/actions";
import { recordIntraday } from "../lib/intraday";
import { downsample, formatNpr, formatPct, formatPrice } from "../lib/nepse";
import { useLiveMarket } from "../lib/use-live-market";

export default function NepseIndex() {
  const { data, isLoading, error, revalidate } = useLiveMarket();

  const up = (data?.nepse.percentChange ?? 0) >= 0;
  const color = up ? Color.Green : Color.Red;

  // Today's recorded readings; with fewer than two, draw previous close -> now.
  const series = data ? recordIntraday(data) : [];
  const points =
    series.length >= 2 ? downsample(series, 120) : data ? [data.nepse.previousClose, data.nepse.value] : [];

  return (
    <Widget.Charts isLoading={isLoading} actions={<CardActions onReload={revalidate} />}>
      {error && !data ? (
        <Widget.EmptyState title="Couldn't load NEPSE" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="No NEPSE data yet" />
      )}
      {data && (
        <Widget.Charts.Item
          id="nepse"
          title={`NEPSE ${formatPrice(data.nepse.value)}`}
          color={color}
          points={points}
          referenceLine={data.nepse.previousClose}
          accessories={[
            { text: { value: formatPct(data.nepse.percentChange), color } },
            {
              text: data.isMarketOpen ? "Live" : "Closed",
              tooltip: `Turnover Rs ${formatNpr(data.nepse.turnover)} · as of ${data.asOf}`,
            },
          ]}
        />
      )}
    </Widget.Charts>
  );
}

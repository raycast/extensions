import { Widget } from "@raycast/api";
import { NO_FAVORITES, WIDGET_LIMIT, WidgetActions } from "../components/WidgetActions";
import { shortCountdown } from "../lib/copy";
import { useFavoriteEntries } from "../lib/data";
import { statusTag } from "../lib/colors";

/** A tile per favorite with its current phase: Regular, Pre-market, Closed… */
export default function MarketStatus() {
  const { entries, now, isLoading } = useFavoriteEntries();

  return (
    <Widget.List layout="tiles" isLoading={isLoading} actions={<WidgetActions />}>
      <Widget.EmptyState {...NO_FAVORITES} />
      {entries.slice(0, WIDGET_LIMIT).map(({ market, status }) => {
        const countdown = shortCountdown(status, now);
        return (
          <Widget.List.Item
            key={market.id}
            id={market.id}
            icon={{ value: market.flag, tooltip: market.name }}
            title={market.shortName}
            subtitle={statusTag(status, "Regular")}
            accessories={countdown ? [{ text: countdown }] : undefined}
            actions={<WidgetActions primary="list" />}
          />
        );
      })}
    </Widget.List>
  );
}

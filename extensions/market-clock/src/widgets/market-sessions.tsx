import { eventColor } from "../lib/colors";
import { Widget } from "@raycast/api";
import { NO_FAVORITES, WIDGET_LIMIT, WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries } from "../lib/data";
import { eventPhrase, eventProgress, timeLeft } from "../lib/events";

/** A ring per favorite: session progress while open, wait elapsed (faded) while closed. */
export default function MarketSessions() {
  const { entries, now, isLoading } = useFavoriteEntries();

  return (
    <Widget.Gauges isLoading={isLoading} actions={<WidgetActions />}>
      <Widget.EmptyState {...NO_FAVORITES} />
      {entries.slice(0, WIDGET_LIMIT).map(({ market, status }) => {
        const event = status.nextEvent;
        return (
          <Widget.Gauges.Item
            key={market.id}
            id={market.id}
            title={market.shortName}
            subtitle={event ? eventPhrase(event, now) : status.label}
            value={event ? timeLeft(event, now) : "—"}
            fraction={event ? eventProgress(event, now) : undefined}
            color={event ? eventColor(event) : undefined}
            isStale={event?.kind !== "close"}
            tooltip={`${market.flag} ${market.name} · ${status.label}`}
            actions={<WidgetActions primary="list" />}
          />
        );
      })}
    </Widget.Gauges>
  );
}

import { eventColor } from "../lib/colors";
import { Widget } from "@raycast/api";
import { NO_FAVORITES, WIDGET_LIMIT, WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries } from "../lib/data";
import { eventProgress, timeLeft, upcomingEvents } from "../lib/events";

/** Dials counting down to each favorite's close (open markets first), then to the next opens. */
export default function SessionDials() {
  const { entries, now, isLoading } = useFavoriteEntries();
  // Closes first (the sort is stable, so each group stays soonest first).
  const events = upcomingEvents(entries, "nearest").sort(
    (a, b) => Number(b.kind === "close") - Number(a.kind === "close"),
  );

  return (
    <Widget.Gauges variant="dial" isLoading={isLoading} actions={<WidgetActions />}>
      <Widget.EmptyState {...NO_FAVORITES} />
      {events.slice(0, WIDGET_LIMIT).map((event) => {
        const { market, status } = event.entry;
        return (
          <Widget.Gauges.Item
            key={market.id}
            id={market.id}
            title={`${market.shortName} · until ${event.kind}`}
            subtitle={`${market.flag} ${market.name} · ${status.label}`}
            value={timeLeft(event, now)}
            fraction={eventProgress(event, now)}
            color={eventColor(event)}
            actions={<WidgetActions primary="list" />}
          />
        );
      })}
    </Widget.Gauges>
  );
}

import { eventColor } from "../lib/colors";
import { Icon, Widget } from "@raycast/api";
import { WIDGET_LIMIT, WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries, usePreferences } from "../lib/data";
import { eventVerb, timeLeft, upcomingEvents } from "../lib/events";
import { formatClock } from "../lib/time";

/** Rows of the next opens and closes across favorites, soonest first. */
export default function UpcomingEvents() {
  const { entries, now, isLoading } = useFavoriteEntries();
  const { hourFormat } = usePreferences();

  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={<WidgetActions />}>
      <Widget.EmptyState title="No upcoming sessions" subtitle="Add favorites in Search Market Hours" />
      {upcomingEvents(entries)
        .slice(0, WIDGET_LIMIT)
        .map((event) => {
          const { market } = event.entry;
          return (
            <Widget.List.Item
              key={`${market.id}-${event.kind}`}
              id={`${market.id}-${event.kind}`}
              icon={{ source: Icon.CircleFilled, tintColor: eventColor(event) }}
              title={`${market.shortName} ${eventVerb(event)}`}
              accessories={[{ text: timeLeft(event, now), tooltip: formatClock(event.at, hourFormat) }]}
              actions={<WidgetActions primary="list" />}
            />
          );
        })}
    </Widget.List>
  );
}

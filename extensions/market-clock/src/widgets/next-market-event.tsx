import { Color, Widget } from "@raycast/api";
import { WidgetActions } from "../components/WidgetActions";
import { useFavoriteEntries, usePreferences } from "../lib/data";
import { eventVerb, upcomingEvents } from "../lib/events";
import { formatClock } from "../lib/time";

/** A live countdown to the next open or close across favorites. Raycast ticks it every second. */
export default function NextMarketEvent() {
  const { entries, isLoading } = useFavoriteEntries();
  const { hourFormat } = usePreferences();
  const next = upcomingEvents(entries)[0];

  if (!next) {
    return (
      <Widget.Timer isLoading={isLoading} title="Market Clock" actions={<WidgetActions />}>
        <Widget.EmptyState title="No upcoming sessions" subtitle="Add favorites in Search Market Hours" />
      </Widget.Timer>
    );
  }

  const { market } = next.entry;
  const verb = eventVerb(next);
  return (
    <Widget.Timer
      isLoading={isLoading}
      title={`${market.shortName} ${verb} in`}
      subtitle={`${market.flag} ${verb} at ${formatClock(next.at, hourFormat)}`}
      endsAt={next.at}
      duration={next.since ? next.at.getTime() - next.since.getTime() : undefined}
      color={next.kind === "close" ? Color.Yellow : Color.Green}
      actions={<WidgetActions />}
    />
  );
}

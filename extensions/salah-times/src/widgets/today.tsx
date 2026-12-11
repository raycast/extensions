import { Widget } from "@raycast/api";
import { CardActions, emptyText, SetUpActions } from "../lib/actions";
import { upcomingDates } from "../lib/hijri";
import { ACCENT, icon, URGENT } from "../lib/icons";
import {
  civilDay,
  formatTime,
  isTomorrowOrLater,
  minutesUntil,
  type PrayerEvent,
  shortWeekday,
  untilText,
} from "../lib/prayers";
import { usePrayers } from "../lib/use-prayers";

// Raycast shows 3 rows up to third width, 6 at half and two-thirds, 9 from three-quarters.
// Narrow cards drop rows from the end, so the order is: previous, next (always the middle of
// the first column), the four after it, then three dates that only wide cards show.
const EVENT_ROWS = 6;

export default function Today() {
  const { prefs, place, now, current, isLoading, error } = usePrayers();

  if (!current || !place) {
    return (
      <Widget.List
        layout={Widget.List.Layout.Rows}
        isLoading={isLoading}
        actions={error ? <SetUpActions /> : undefined}
      >
        <Widget.EmptyState {...emptyText(error, prefs.city)} />
      </Widget.List>
    );
  }

  const events: PrayerEvent[] = [current.previous, current.next, ...current.after].slice(0, EVENT_ROWS);
  const dates = upcomingDates(civilDay(now, place.timeZone), parseInt(prefs.hijriAdjustment || "0", 10));
  const closing = minutesUntil(current.next.time, now) <= 10;

  return (
    <Widget.List layout={Widget.List.Layout.Rows} isLoading={false} actions={<CardActions />}>
      {events.map((event) => {
        const isNext = event.id === current.next.id;
        const tint = isNext ? (closing ? URGENT : ACCENT) : undefined;
        return (
          <Widget.List.Item
            key={event.id}
            id={event.id}
            title={event.name}
            subtitle={
              isTomorrowOrLater(event.time, now, place.timeZone) ? shortWeekday(event.time, place.timeZone) : undefined
            }
            icon={icon(event.kind, tint)}
            accessories={[
              {
                text: tint
                  ? { value: formatTime(event.time, place.timeZone), color: tint }
                  : formatTime(event.time, place.timeZone),
                tooltip: isNext ? untilText(event.time, now) : undefined,
              },
            ]}
          />
        );
      })}
      {dates.map((date) => (
        <Widget.List.Item
          key={date.id}
          id={date.id}
          title={date.title}
          icon={icon(date.kind)}
          accessories={[{ text: date.when }]}
        />
      ))}
    </Widget.List>
  );
}

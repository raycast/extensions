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

  // With no location yet there are no rows, and Raycast shows the empty state instead.
  const ready = current && place ? current : undefined;
  const timeZone = place?.timeZone;
  const events: PrayerEvent[] = ready ? [ready.previous, ready.next, ...ready.after].slice(0, EVENT_ROWS) : [];
  const dates = place ? upcomingDates(civilDay(now, timeZone), parseInt(prefs.hijriAdjustment || "0", 10)) : [];
  const closing = ready ? minutesUntil(ready.next.time, now) <= 10 : false;

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={ready ? <CardActions /> : error ? <SetUpActions /> : undefined}
    >
      <Widget.EmptyState {...emptyText(error, prefs.city)} />
      {events.map((event) => {
        const isNext = event.id === ready?.next.id;
        const tint = isNext ? (closing ? URGENT : ACCENT) : undefined;
        return (
          <Widget.List.Item
            key={event.id}
            id={event.id}
            title={event.name}
            subtitle={isTomorrowOrLater(event.time, now, timeZone) ? shortWeekday(event.time, timeZone) : undefined}
            icon={icon(event.kind, tint)}
            accessories={[
              {
                text: tint
                  ? { value: formatTime(event.time, timeZone), color: tint }
                  : formatTime(event.time, timeZone),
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

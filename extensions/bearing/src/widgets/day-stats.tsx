import { Color, Widget } from "@raycast/api";
import { freeMinutes, useDay } from "../day";
import { at, until } from "../bearing";

/** Free time left, tasks due, time focused and what's still on the calendar. */
export default function DayStats() {
  const { data, isLoading, empty, actions, now, timed, left } = useDay();
  // ponytail: the day is read as 8 AM to 10 PM; make it a preference if people ask.
  const free = freeMinutes(timed, now);
  const open = Math.max(
    0,
    (new Date(now).setHours(22, 0, 0, 0) - Math.max(now, new Date(now).setHours(8, 0, 0, 0))) / 60_000,
  );
  const planned = timed.reduce((m, s) => m + (+at(s.end) - +at(s.start)) / 60_000, 0);
  const done = timed.filter((s) => +at(s.end) <= now).length;
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.EmptyState {...(empty ?? { title: "Today", subtitle: "Nothing to show yet" })} />
      {data && (
        <>
          <Widget.Stats.Item
            title="Free Today"
            value={free ? until(free * 60_000) : "None"}
            fraction={open ? Math.min(1, free / open) : 0}
            color={Color.Green}
          />
          <Widget.Stats.Item
            title="Due"
            value={String(data.due.length)}
            color={data.due.some((t) => t.due && t.due < data.today) ? Color.Red : Color.Orange}
          />
          <Widget.Stats.Item
            title="Focused"
            value={data.focus.active ? until(data.focus.focused_minutes * 60_000) : "—"}
          />
          <Widget.Stats.Item
            title="Done"
            value={`${done} of ${timed.length}`}
            fraction={timed.length ? done / timed.length : undefined}
            color={Color.Blue}
            tooltip={`${until(planned * 60_000)} planned · ${left.length} left`}
          />
        </>
      )}
    </Widget.Stats>
  );
}

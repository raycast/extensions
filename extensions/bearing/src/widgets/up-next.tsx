import { Color, Widget } from "@raycast/api";
import { useDay } from "../day";
import { at, clock } from "../bearing";

/** A countdown: to the end of the focus phase, the block you're in, or the start of what's next. */
export default function UpNext() {
  const { data, isLoading, empty, actions, now, current, next } = useDay();
  const f = data?.focus.active ? data.focus : undefined;
  const timer = f
    ? {
        title: f.title || "Focus",
        subtitle: f.paused ? "Paused" : f.rest ? "On a break" : `${f.focused_minutes} min focused`,
        endsAt: now + f.phase_left_minutes * 60_000,
        pausedAt: f.paused ? now : undefined,
        color: f.paused ? Color.SecondaryText : Color.Green,
      }
    : current
      ? {
          title: current.title,
          subtitle: `Now · until ${clock(current.end)}`,
          endsAt: at(current.end),
          duration: +at(current.end) - +at(current.start),
          color: Color.Green,
        }
      : next
        ? { title: next.title, subtitle: `Starts at ${clock(next.start)}`, endsAt: at(next.start), color: Color.Blue }
        : undefined;
  return (
    <Widget.Timer isLoading={isLoading} actions={actions} title={timer?.title ?? "Up Next"} {...timer}>
      <Widget.EmptyState {...(empty ?? { title: "Nothing Next", subtitle: "The rest of today is open" })} />
    </Widget.Timer>
  );
}

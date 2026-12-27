// What's next on the calendar: the rule, Navigate Calendar's window title, and what the Next Event
// widget's card says. No Raycast APIs in this file: the tests run it in plain Node.
import { addDays, formatTime, isDeclined, sameDay } from "./event-basics";
import type { CalEvent } from "./events";
import { dateSpan, ellipsize, formatDate } from "./text";

const NEXT_TITLE_MAX = 30;
const NOTHING_NEXT = "Nothing coming up this week";
const DAY_MS = 24 * 60 * 60000;

export interface NextUp {
  event: CalEvent;
  /** `now`: it's in progress. `next`: it hasn't started. */
  state: "now" | "next";
}

/**
 * The timed event in progress, else the next one to start. All-day, declined and canceled events
 * are skipped, as in My Schedule. When a new event starts within 10 minutes it takes over from
 * the one in progress.
 */
export function nextUp(events: CalEvent[], now: Date): NextUp | undefined {
  const timed = events.filter((e) => !e.allDay && !isDeclined(e));
  const t = now.getTime();
  const current = timed
    .filter((e) => new Date(e.start).getTime() <= t && new Date(e.end).getTime() > t)
    .sort((a, b) => a.end.localeCompare(b.end))[0];
  const next = timed.filter((e) => new Date(e.start).getTime() > t).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (current && !(next && new Date(next.start).getTime() - t <= 10 * 60000)) return { event: current, state: "now" };
  return next && { event: next, state: "next" };
}

function duration(ms: number): string {
  const mins = Math.max(1, Math.round(ms / 60000));
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

/** Navigate Calendar's title: "Now: … · ends in 20m" while a timed event runs, else "Next: … · in 1h 42m". */
export function nextUpTitle(events: CalEvent[] | undefined, now: Date): string | undefined {
  if (!events) return undefined;
  const up = nextUp(events, now);
  if (!up) return NOTHING_NEXT;
  const title = ellipsize(up.event.title || "(No title)", NEXT_TITLE_MAX);
  if (up.state === "now")
    return `Now: ${title} · ends in ${duration(new Date(up.event.end).getTime() - now.getTime())}`;
  const start = new Date(up.event.start);
  if (sameDay(start, now)) return `Next: ${title} · in ${duration(start.getTime() - now.getTime())}`;
  const when = sameDay(start, addDays(now, 1)) ? "tomorrow" : formatDate(start, { weekday: "short" });
  return `Next: ${title} · ${when} ${formatTime(start)}`;
}

/** The widget's card: the event's title, and under it its time and how long until it starts or ends. */
export function nextEventCard(up: NextUp | undefined, now: Date): { title: string; subtitle?: string } {
  if (!up) return { title: NOTHING_NEXT };
  const title = up.event.title || "(No title)";
  const start = new Date(up.event.start);
  const end = new Date(up.event.end);
  // Two times alone would misread for an event a day long or longer: it gets its dates
  const range =
    end.getTime() - start.getTime() >= DAY_MS ? dateSpan(start, end) : `${formatTime(start)} – ${formatTime(end)}`;
  if (up.state === "now") return { title, subtitle: `${range} · ends in ${duration(end.getTime() - now.getTime())}` };
  if (sameDay(start, now)) return { title, subtitle: `${range} · in ${duration(start.getTime() - now.getTime())}` };
  if (sameDay(start, addDays(now, 1))) return { title, subtitle: `Tomorrow ${formatTime(start)}` };
  // A week from today has today's weekday, so it needs its date too
  const day = formatDate(start, { weekday: "short" });
  const date = sameDay(start, addDays(now, 7)) ? ` ${formatDate(start, { month: "numeric", day: "numeric" })}` : "";
  return { title, subtitle: `${day}${date} ${formatTime(start)}` };
}

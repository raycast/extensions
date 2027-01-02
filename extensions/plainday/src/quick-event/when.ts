import { formatTime, sameDay } from "../event-basics";
import type { ParsedEvent } from "./parse";

const dayText = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** The date and time in New Event's preview, and in the message once the event is made. No Raycast imports. */
export function whenText({ start, end, allDay, multiDay }: ParsedEvent): string {
  if (allDay)
    return sameDay(start, end) ? `${dayText(start)}, all day` : `${dayText(start)} – ${dayText(end)}, all day`;
  if (multiDay) return `${dayText(start)}, ${formatTime(start)} – ${dayText(end)}, ${formatTime(end)}`;
  const mins = Math.round((end.getTime() - start.getTime()) / 60000);
  const dur = `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, "0")}`;
  return `${dayText(start)}, ${formatTime(start)} – ${formatTime(end)} (${dur})`;
}

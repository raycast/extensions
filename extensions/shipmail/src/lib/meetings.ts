import type { CalendarEvent } from "shipmail";

import { safeExternalHref } from "./safe-url";

const JOIN_BEFORE_MS = 15 * 60 * 1000;

export type Meeting = { readonly title: string; readonly url: string; readonly start: number; readonly end: number };

type EventFields = Pick<CalendarEvent, "video_url" | "all_day" | "status" | "title" | "start" | "end">;

export function upcoming(events: readonly EventFields[], now: number): Meeting[] {
  return events
    .flatMap((event) => {
      const url = safeExternalHref(event.video_url);
      if (!url || event.all_day || event.status === "cancelled") return [];
      return [
        { title: event.title || "Untitled meeting", url, start: Date.parse(event.start), end: Date.parse(event.end) },
      ];
    })
    .filter((meeting) => meeting.end > now)
    .sort((a, b) => a.start - b.start);
}

export function joinable(meetings: readonly Meeting[], now: number): Meeting | undefined {
  return meetings.find((meeting) => meeting.start - JOIN_BEFORE_MS <= now);
}

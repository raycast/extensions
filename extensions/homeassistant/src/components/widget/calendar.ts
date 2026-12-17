import { getCalendarEvents, HAEvent } from "@components/calendar/utils";
import { State } from "@lib/haapi";
import { useEffect, useState } from "react";

export interface WidgetCalendarEvent extends HAEvent {
  entityId: string;
}

/**
 * Upcoming events of the given calendars. The loading state is derived from the request key,
 * so that Raycast never saves a card before the events of the current calendars arrived.
 */
export function useCalendarEvents(calendars: State[], daysAhead: number) {
  // a calendar entity gets updated whenever its current or next event changes
  const key = calendars.map((c) => `${c.entity_id}@${c.last_updated}`).join();
  const [result, setResult] = useState<{ key: string; events: WidgetCalendarEvent[]; error?: unknown }>();

  useEffect(() => {
    if (!key) {
      return;
    }
    let isCancelled = false;
    async function fetchEvents() {
      try {
        const startDateTime = new Date();
        const endDateTime = new Date(startDateTime);
        endDateTime.setDate(endDateTime.getDate() + daysAhead);
        const response = await getCalendarEvents(calendars, { startDateTime, endDateTime });
        const events = Object.entries(response ?? {}).flatMap(([entityId, calendar]) =>
          (calendar.events ?? []).map((event) => ({ ...event, entityId })),
        );
        if (!isCancelled) {
          setResult({ key, events });
        }
      } catch (error) {
        if (!isCancelled) {
          setResult({ key, events: [], error });
        }
      }
    }
    fetchEvents();
    return () => {
      isCancelled = true;
    };
  }, [key, daysAhead]);

  // without any calendar there is nothing to show, not even the events of the previous ones
  const current = key ? result : undefined;
  return { events: current?.events ?? [], error: current?.error, isLoading: !!key && result?.key !== key };
}

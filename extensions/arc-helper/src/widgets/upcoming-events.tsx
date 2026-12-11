import { ActionPanel, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API, EventsScheduleResponse } from "../api";
import {
  EVENT_STATUS,
  EventWithStatus,
  currentEvents,
  eventKey,
  formatTime,
  nextEventChange,
  timeUntil,
} from "../events";
import { useNow } from "../ui";
import { CardActions, OpenCommandAction, OpenEventMapAction, RETRY_HINT } from "../widget-actions";

function accessoriesFor(event: EventWithStatus): Widget.Accessory[] {
  const color = EVENT_STATUS[event.status].color;
  if (event.status === "active") {
    return [{ text: { value: `Until ${formatTime(event.endDate)}`, color }, tooltip: "Active now" }];
  }
  return [
    { text: formatTime(event.startDate) },
    { text: { value: `in ${timeUntil(event)}`, color }, tooltip: `Starts at ${formatTime(event.startDate)}` },
  ];
}

export default function UpcomingEvents() {
  const { map } = getPreferenceValues<Preferences.Widgets.UpcomingEvents>();
  const { isLoading, data, error, revalidate } = useFetch<EventsScheduleResponse>(API.eventsSchedule, {
    keepPreviousData: true,
  });

  const schedule = data?.data ?? [];
  const now = useNow(nextEventChange(schedule, Date.now()));
  // Widgets show at most 12 items; active events come first so narrow cards keep them.
  const events = currentEvents(schedule, now, map).slice(0, 12);
  const failed = !!error && !data;

  const openTimers = <OpenCommandAction title="Open Event Timers" command="event-timers" icon={Icon.Clock} />;

  return (
    <Widget.List
      isLoading={isLoading}
      layout="rows"
      actions={<CardActions open={openTimers} onRetry={revalidate} failed={failed} />}
    >
      {events.map((event) => (
        <Widget.List.Item
          key={eventKey(event)}
          id={eventKey(event)}
          icon={{ value: { source: event.icon, fallback: Icon.Clock }, tooltip: event.map }}
          title={event.name}
          subtitle={event.map}
          accessories={accessoriesFor(event)}
          actions={
            <ActionPanel>
              <OpenEventMapAction map={event.map} />
              {openTimers}
            </ActionPanel>
          }
        />
      ))}
      <Widget.EmptyState
        title={failed ? "Couldn't load events" : "No upcoming events"}
        subtitle={failed ? `MetaForge may be unavailable. ${RETRY_HINT}` : undefined}
      />
    </Widget.List>
  );
}

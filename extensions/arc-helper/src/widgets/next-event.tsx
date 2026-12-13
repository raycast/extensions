import { Color, Icon, Widget, getPreferenceValues } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { API, EventsScheduleResponse } from "../api";
import { ALL_MAPS, currentEvents, formatTime, nextEventChange } from "../events";
import { useNow } from "../ui";
import { CardActions, OpenCommandAction, OpenEventMapAction, RETRY_HINT } from "../widget-actions";

export default function NextEvent() {
  const { map } = getPreferenceValues<Preferences.Widgets.NextEvent>();
  const { isLoading, data, error, revalidate } = useFetch<EventsScheduleResponse>(API.eventsSchedule, {
    keepPreviousData: true,
  });

  const schedule = data?.data ?? [];
  // Re-render when the event shown ends or the next one starts, so the card switches to what comes next.
  const now = useNow(nextEventChange(schedule, Date.now()));
  // Active events sort first, so this is the running event, or the next one to start.
  const event = currentEvents(schedule, now, map)[0];
  const isActive = event?.status === "active";
  const failed = !!error && !data;
  const where = map === ALL_MAPS ? `${event?.map} · ` : "";

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={event ? (isActive ? `${event.name} ends` : event.name) : "Next Event"}
      subtitle={
        event
          ? isActive
            ? `${where}until ${formatTime(event.endDate)}`
            : `${where}starts ${formatTime(event.startDate)}`
          : undefined
      }
      endsAt={event ? (isActive ? event.endTime : event.startTime) : undefined}
      duration={isActive ? event.endTime - event.startTime : undefined}
      color={isActive ? Color.Green : undefined}
      actions={
        <CardActions
          open={
            <>
              {event && <OpenEventMapAction map={event.map} />}
              <OpenCommandAction title="Open Event Timers" command="event-timers" icon={Icon.Clock} />
            </>
          }
          onRetry={revalidate}
          failed={failed}
        />
      }
    >
      <Widget.EmptyState
        title={failed ? "Couldn't load events" : "No upcoming events"}
        subtitle={failed ? `MetaForge may be unavailable. ${RETRY_HINT}` : undefined}
      />
    </Widget.Timer>
  );
}

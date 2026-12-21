import { EntityPickerSubmenu, pickStates, useWidgetSelection } from "@components/widget/selection";
import { addDays, getCalendarColorByIndex } from "@components/calendar/utils";
import { useCalendarEvents, WidgetCalendarEvent } from "@components/widget/calendar";
import {
  OpenCommandAction,
  OpenInHomeAssistantAction,
  useWidgetDomainStates,
  WidgetEmptyState,
} from "@components/widget/utils";
import { getFriendlyName } from "@lib/utils";
import { ActionPanel, Icon, Widget } from "@raycast/api";

const DAYS_AHEAD = 7;

function parseDate(value: string): Date {
  // all-day events come without time and mean local midnight, not UTC midnight
  return new Date(value.includes("T") ? value : `${value}T00:00:00`);
}

function startText(event: WidgetCalendarEvent): string {
  const start = parseDate(event.start);
  const today = new Date().setHours(0, 0, 0, 0);
  // an event which started on an earlier day is still running today
  const day = new Date(Math.max(start.getTime(), today));
  let text = day.toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
  if (day.toDateString() === new Date(today).toDateString()) {
    text = "Today";
  } else if (day.toDateString() === addDays(new Date(today), 1).toDateString()) {
    text = "Tomorrow";
  }
  if (event.start.includes("T") && start.getTime() >= today) {
    text += ` ${start.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
  }
  return text;
}

export default function CalendarWidget() {
  const { states, error: statesError, isLoading: isLoadingStates } = useWidgetDomainStates("calendar");
  const [selected, setSelected] = useWidgetSelection("calendar");
  const calendars = pickStates(states, ["calendar.*"], selected);
  const { events, error: eventsError, isLoading: isLoadingEvents } = useCalendarEvents(calendars, DAYS_AHEAD);
  const error = statesError ?? eventsError;
  // same order as the calendar command, so that a calendar has the same color in both places
  const colorOrder = states
    ?.filter((s) => s.entity_id.startsWith("calendar."))
    .sort((a, b) => getFriendlyName(a).localeCompare(getFriendlyName(b)))
    .map((s) => s.entity_id);
  const upcoming = events
    .filter((e) => parseDate(e.end) > new Date())
    .sort((a, b) => parseDate(a.start).getTime() - parseDate(b.start).getTime());
  // events have no id of their own, identical ones are told apart by their count
  const seen = new Map<string, number>();
  const items = upcoming.slice(0, 12).map((event) => {
    const fields = JSON.stringify([event.entityId, event.start, event.end, event.summary]);
    const count = seen.get(fields) ?? 0;
    seen.set(fields, count + 1);
    return { event, id: `${fields}${count}` };
  });
  return (
    <Widget.List
      isLoading={isLoadingStates || isLoadingEvents}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <OpenCommandAction name="calendar" title="Show Calendar" />
          <EntityPickerSubmenu
            multiple
            title="Choose Calendars"
            candidates={states?.filter((s) => s.entity_id.startsWith("calendar."))}
            selected={selected}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="No upcoming events" subtitle={`Next ${DAYS_AHEAD} days`} />
      {items.map(({ event, id }) => {
        const calendar = calendars?.find((c) => c.entity_id === event.entityId);
        return (
          <Widget.List.Item
            key={id}
            id={id}
            title={event.summary}
            icon={{
              value: {
                source: Icon.Circle,
                tintColor: getCalendarColorByIndex(colorOrder?.indexOf(event.entityId) ?? 0),
              },
              tooltip: calendar ? getFriendlyName(calendar) : event.entityId,
            }}
            accessories={[{ text: startText(event) }]}
            actions={
              <ActionPanel>
                <OpenInHomeAssistantAction path="calendar" />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}

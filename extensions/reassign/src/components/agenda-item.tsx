import { Color, Icon, List } from "@raycast/api";
import type { ReactNode } from "react";
import { allDayLabel, clockPart, formatEventTime, humanDuration } from "../lib/format";
import {
  Area,
  ActivityType,
  areaActivityNames,
  Calendar,
  eventMeeting,
  groupOverMinutes,
  groupTag,
  homeCalendarId,
  isGroupEvent,
  isRecurring,
  isReflected,
  isTickedDone,
  MIRROR_STYLE_LABELS,
  reflectState,
  resolveActivity,
  resolveArea,
  ScheduleEvent,
  shieldLabel,
  spanMinutes,
  taskGroupId,
} from "../lib/schedule-model";

/**
 * One agenda row. In the plain list it shows the area tag, source, and time as
 * accessories. In detail mode the list narrows and a `BlockDetail` pane carries
 * the full metadata, so the row shows just the name and start time.
 */
export function AgendaItem(props: {
  event: ScheduleEvent;
  areas: Area[];
  actions: ReactNode;
  activityTypes?: ActivityType[];
  calendars?: Calendar[];
  defaultCalendarId?: string | null;
  isShowingDetail?: boolean;
  // The name of the group that holds this task, from the same day's read.
  groupName?: string;
}) {
  const { event, areas, actions, activityTypes, isShowingDetail, defaultCalendarId, groupName } = props;
  const calendars = props.calendars ?? [];
  return (
    <List.Item
      icon={eventIcon(event)}
      title={event.name || "(untitled)"}
      subtitle={isShowingDetail ? (allDayLabel(event) ?? clockPart(event.start)) : undefined}
      keywords={eventKeywords(event, areas, activityTypes ?? [], calendars, defaultCalendarId)}
      accessories={isShowingDetail ? undefined : accessories(event, areas, calendars, defaultCalendarId, groupName)}
      detail={
        isShowingDetail ? (
          <BlockDetail
            event={event}
            areas={areas}
            activityTypes={activityTypes ?? []}
            calendars={calendars}
            defaultCalendarId={defaultCalendarId}
            groupName={groupName}
          />
        ) : undefined
      }
      actions={actions}
    />
  );
}

/** The right-hand detail pane: a title/notes body and a metadata table. */
export function BlockDetail(props: {
  event: ScheduleEvent;
  areas: Area[];
  activityTypes: ActivityType[];
  calendars: Calendar[];
  defaultCalendarId?: string | null;
  groupName?: string;
}) {
  const { event, areas, activityTypes, calendars, defaultCalendarId } = props;
  const group = isGroupEvent(event);
  const over = groupOverMinutes(event);
  const inGroup = taskGroupId(event) ? (props.groupName ?? "A group") : "";
  const title = event.name || "(untitled)";
  const area = resolveArea(event, areas);
  const activity = resolveActivity(event, activityTypes);
  const status = reflectLabel(event);
  const notes = typeof event.notes === "string" ? event.notes.trim() : "";
  const source = calendarText(event, calendars, defaultCalendarId);
  const mirrors = (event.mirrorCalendarIds ?? [])
    .map((id) => mirrorLabel(id, event, calendars))
    .filter(Boolean)
    .join(", ");
  // An all-day row is always 24h on its day, so a duration adds nothing.
  const minutes = allDayLabel(event) ? null : spanMinutes(event);
  const meeting = eventMeeting(event);
  const locationText = typeof event.location?.text === "string" ? event.location.text.trim() : "";

  return (
    <List.Item.Detail
      markdown={`# ${title}${notes ? `\n\n${notes}` : ""}`}
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Time" text={formatEventTime(event)} />
          {minutes !== null ? <List.Item.Detail.Metadata.Label title="Duration" text={humanDuration(minutes)} /> : null}
          {meeting ? (
            <List.Item.Detail.Metadata.Link
              title="Meeting"
              target={meeting.url}
              text={meeting.label ? `Join ${meeting.label}` : "Join"}
            />
          ) : null}
          {locationText ? <List.Item.Detail.Metadata.Label title="Location" text={locationText} /> : null}
          {area ? (
            <List.Item.Detail.Metadata.TagList title="Area">
              <List.Item.Detail.Metadata.TagList.Item text={area.name} color={area.color} />
            </List.Item.Detail.Metadata.TagList>
          ) : null}
          {activity ? <List.Item.Detail.Metadata.Label title="Activity Type" text={activity.name} /> : null}
          {group ? <List.Item.Detail.Metadata.Label title="Group" text={groupTag(event)} /> : null}
          {group ? (
            <List.Item.Detail.Metadata.Label title="Shield" text={shieldLabel(event, areas, activityTypes)} />
          ) : null}
          {over > 0 ? <List.Item.Detail.Metadata.Label title="Over by" text={humanDuration(over)} /> : null}
          {inGroup ? <List.Item.Detail.Metadata.Label title="In group" text={inGroup} /> : null}
          <List.Item.Detail.Metadata.Label title="Calendar" text={source || "Reassign"} />
          {mirrors ? <List.Item.Detail.Metadata.Label title="Mirrored to" text={mirrors} /> : null}
          {status ? <List.Item.Detail.Metadata.Label title="Status" text={status} /> : null}
          {event.warning ? <List.Item.Detail.Metadata.Label title="Warning" text={event.warning} /> : null}
        </List.Item.Detail.Metadata>
      }
    />
  );
}

/** "Work (Busy)": the mirror name, plus its copy style when the event sets one. */
function mirrorLabel(id: string, event: ScheduleEvent, calendars: Calendar[]): string | undefined {
  const name = calendars.find((c) => c.id === id)?.name;
  const style = event.mirrorStyles?.[id];
  const label = style ? MIRROR_STYLE_LABELS[style] : undefined;
  return name && label ? `${name} (${label})` : name;
}

/** Search keywords for a row: the area, activity, and source names, when present. */
function eventKeywords(
  event: ScheduleEvent,
  areas: Area[],
  activityTypes: ActivityType[],
  calendars: Calendar[],
  defaultCalendarId?: string | null,
): string[] {
  const words = areaActivityNames(event, areas, activityTypes);
  if (isGroupEvent(event)) words.push("Group");
  const source = homeCalendarName(event, calendars, defaultCalendarId);
  if (source) words.push(source);
  return words;
}

function eventIcon(event: ScheduleEvent) {
  if (event.readOnly) return { source: Icon.Lock, tintColor: Color.SecondaryText };
  if (isReflected(event) || isTickedDone(event)) return { source: Icon.CheckCircle, tintColor: Color.Green };
  if (isGroupEvent(event)) return { source: Icon.Layers, tintColor: Color.SecondaryText };
  return { source: Icon.Dot, tintColor: Color.PrimaryText };
}

function accessories(
  event: ScheduleEvent,
  areas: Area[],
  calendars: Calendar[],
  defaultCalendarId?: string | null,
  groupName?: string,
): List.Item.Accessory[] {
  const items: List.Item.Accessory[] = [];
  // A group has no area. Its tag and an overfill show in its place.
  if (isGroupEvent(event)) {
    items.push({ tag: groupTag(event) });
    const over = groupOverMinutes(event);
    if (over > 0) items.push({ icon: Icon.Warning, tooltip: `Over by ${humanDuration(over)}` });
  }
  if (taskGroupId(event)) items.push({ icon: Icon.Layers, tooltip: `In ${groupName ?? "a group"}` });
  const area = resolveArea(event, areas);
  if (area) items.push({ tag: { value: area.name, color: area.color } });
  if (isRecurring(event)) items.push({ icon: Icon.Repeat, tooltip: "Repeats" });
  const meeting = eventMeeting(event);
  if (meeting) items.push({ icon: Icon.Video, tooltip: meeting.label ?? "Has a meeting link" });
  const source = calendarText(event, calendars, defaultCalendarId);
  if (source) items.push({ icon: Icon.Calendar, tooltip: source });
  items.push({ text: formatEventTime(event) });
  return items;
}

/**
 * The resolved calendar name or sync origin of a block, or "" when it cannot be
 * named yet. Never returns the "Connected calendar" loading placeholder, so it is
 * safe to feed to `List.Item.keywords` (a search-index prop): the placeholder must
 * not leak into the built-in search index. The name comes from GET /calendars by
 * the home calendar id; an unknown one falls back to `source` for a synced block.
 */
function homeCalendarName(event: ScheduleEvent, calendars: Calendar[], defaultCalendarId?: string | null): string {
  const homeId = homeCalendarId(event, defaultCalendarId);
  const home = homeId ? calendars.find((c) => c.id === homeId) : undefined;
  if (home) return home.name;
  // During a move, `source` names the old calendar, not the home that the id gives.
  if (event.homePending) return "";
  return event.source && event.source !== "reassign" ? sourceLabel(event.source) : "";
}

// The provider labels of the Reassign web app (`lib/event-sources/descriptors.ts`).
const SOURCE_LABELS: Record<string, string> = {
  apple_calendar: "Apple Calendar",
  apple_health: "Apple Health",
  apple_reminders: "Apple Reminders",
  caldav: "CalDAV",
  google: "Google Calendar",
  google_health: "Google Health",
  google_tasks: "Google Tasks",
  linear: "Linear",
  microsoft: "Outlook Calendar",
  microsoft_todo: "Microsoft To Do",
  ticktick: "TickTick",
  todoist: "Todoist",
};

/** The display name of a sync source. An unknown key reads as words: "new_app" is "New app". */
export function sourceLabel(source: string): string {
  if (Object.hasOwn(SOURCE_LABELS, source)) return SOURCE_LABELS[source];
  const words = source.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : source;
}

/**
 * The calendar label of a block for user-read surfaces (the BlockDetail
 * "Calendar" label and the accessory tooltip). Returns the resolved name, the
 * sync origin, or the "Connected calendar" placeholder while GET /calendars
 * cannot yet name a known home; "" for a Reassign-only block (rendered as
 * "Reassign" by callers). Differs from `homeCalendarName` only in the placeholder.
 */
function homeCalendarLabel(event: ScheduleEvent, calendars: Calendar[], defaultCalendarId?: string | null): string {
  const name = homeCalendarName(event, calendars, defaultCalendarId);
  if (name) return name;
  const homeId = homeCalendarId(event, defaultCalendarId);
  return homeId ? "Connected calendar" : "";
}

/** The home label, with "(move pending)" while the sync has not moved the event yet. */
function calendarText(event: ScheduleEvent, calendars: Calendar[], defaultCalendarId?: string | null): string {
  const label = homeCalendarLabel(event, calendars, defaultCalendarId);
  return label && event.homePending ? `${label} (move pending)` : label;
}

/** A human status label for a reflected or ticked block, or "" when it is still open. */
function reflectLabel(event: ScheduleEvent): string {
  const state = reflectState(event);
  if (state) return state.charAt(0).toUpperCase() + state.slice(1);
  return isTickedDone(event) ? "Done" : "";
}

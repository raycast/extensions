// Raw /schedule wire types (subset the extension uses) plus the transforms that
// turn a payload into view models for `agenda` and `now`.
// A span is start + end, both local datetimes ("YYYY-MM-DDTHH:MM") in the
// account timezone. The end is after the start. Durations are computed here.

import { clockPart, datePart, localMinutesBetween } from "./format";
import type { GroupAccepts } from "./api";
import {
  isPriority,
  type Priority,
  PRIORITY_LABELS,
  REFLECT_STATUSES,
  type EventKind,
  type MirrorStyle,
  type ReflectStatus,
} from "./wire";

export interface Area {
  id: string;
  name: string;
  color: string;
}

// An archived project refuses a new link.
export interface Project {
  id: string;
  name: string;
  areaId: string | null;
  archived?: true;
}

export interface ActivityType {
  id: string;
  name: string;
  pattern?: string;
}

/** The account's wall clock as a local datetime ("YYYY-MM-DDTHH:MM"). */
export type Now = string;

export interface ReflectState {
  status?: ReflectStatus;
}

export interface ScheduleEvent {
  id: string;
  start: string; // local datetime; its date part is the event's day
  end: string; // local datetime
  name: string;
  notes?: string;
  kind?: EventKind;
  source?: string;
  recurrence?: string;
  readOnly?: boolean;
  warning?: string;
  // The home calendar and the one-way copies (ids from GET /calendars). Null = Reassign only.
  calendarId?: string | null;
  // `calendarId` is a move to another calendar that the sync has not done yet.
  // `source` still names the provider of the old calendar.
  homePending?: true;
  mirrorCalendarIds?: string[];
  // The copy style per mirror id. A mirror without a key uses its calendar's default.
  mirrorStyles?: Record<string, MirrorStyle>;
  meeting?: { url?: string; label?: string };
  location?: { text?: string; url?: string };
  areaId?: string | null;
  activityTypeId?: string | null;
  projectId?: string | null;
  priority?: number; // 0 none to 4 urgent
  // An all-day event. A read repeats it on each day with one bare id; start and end are of that day.
  allDaySpan?: AllDaySpan;
  // The linked task is done in its task app.
  taskDone?: true;
  // When the user ticked this day done; null is not done. A linked task uses `taskDone`.
  completedAt?: string | null;
  // A group is only a layer: its span takes no time, and its tasks (the events
  // fully inside it) keep their kind and take the time. An older read omits these keys.
  isGroup?: boolean;
  // The time shield of a group: the ids that its tasks may have. Null is no shield; empty lists accept any.
  accepts?: { areaIds?: string[] | null; activityTypeIds?: string[] | null } | null;
  taskIds?: string[]; // a group: its tasks on this day
  overMinutes?: number; // a group: the minutes by which its tasks overfill it
  groupId?: string | null; // a task: the group that holds it on this day
  reflect?: ReflectState;
  [key: string]: unknown;
}

/** The whole event of an all-day row: dates are YYYY-MM-DD, `endDate` is inclusive. */
export interface AllDaySpan {
  startDate: string;
  endDate: string;
  days: number;
  dayIndex: number; // this day of the event, from 1
}

/** The span fact of an all-day row, or null for a timed block. A bad `days` reads as 1. */
export function allDaySpanOf(event: ScheduleEvent): AllDaySpan | null {
  const span = event.allDaySpan;
  if (!span || typeof span !== "object") return null;
  const days = Number.isInteger(span.days) && span.days > 0 ? span.days : 1;
  return { ...span, days };
}

/** The user-facing name of each mirror copy style, in menu order. */
export const MIRROR_STYLE_LABELS: Record<MirrorStyle, string> = {
  full: "Full details",
  private: "Private",
  busy: "Busy",
};

export interface FreeSlot {
  start: string;
  end: string;
}

export interface ScheduleDay {
  date: string;
  events?: ScheduleEvent[];
  freeSlots?: FreeSlot[];
}

/** A parked item from a GET /inbox page. */
export interface BacklogItem {
  id: string;
  name: string;
  notes?: string;
  durationMinutes?: number;
  plannedDate?: string;
  kind?: EventKind; // the kind the block takes when scheduled
  areaId?: string | null;
  activityTypeId?: string | null;
  // An older server omits both keys.
  projectId?: string | null;
  priority?: number; // 0 none to 4 urgent
  [key: string]: unknown;
}

/** One connected calendar from GET /calendars. Only a writable one is a sync target. */
export interface Calendar {
  id: string;
  name: string;
  provider?: string;
  kind?: string;
  account?: string;
  color?: string;
  writable?: boolean;
}

export interface CalendarsResponse {
  defaultCalendarId?: string | null;
  calendars?: Calendar[];
}

export interface ScheduleResponse {
  now: Now;
  timezone: string; // IANA name; every local datetime in the response is in it
  days: ScheduleDay[];
  areas: Area[];
  activityTypes: ActivityType[];
  projects?: Project[];
  userPreferences?: { conflictPolicy?: string };
  // Only with `includeSeries`: each recurring master. Its span is the anchor occurrence.
  series?: {
    id: string;
    start: string;
    end: string;
    // null: Reassign only. Absent: the default calendar.
    calendarId?: string | null;
    mirrorCalendarIds?: string[];
    mirrorStyles?: Record<string, MirrorStyle>;
  }[];
}

/** Convert "HH:MM" to minutes since midnight. Returns null on a bad value. */
export function minutesFromClock(clock: string | undefined): number | null {
  if (!clock) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export interface Span {
  start: string;
  end: string;
}

/**
 * Start/end minutes from midnight of `dayDate` (default: the start's day). A tail
 * row from the previous day gets a negative start. Null on a malformed span.
 */
export function eventRange(span: Span, dayDate = datePart(span.start)): { start: number; end: number } | null {
  const midnight = `${dayDate}T00:00`;
  const start = localMinutesBetween(midnight, span.start);
  const end = localMinutesBetween(midnight, span.end);
  if (start === null || end === null || end <= start) return null;
  return { start, end };
}

/** The length of a span in minutes, or null when the span is malformed. */
export function spanMinutes(span: Span): number | null {
  const range = eventRange(span);
  return range ? range.end - range.start : null;
}

/** True for the tail of a block that started on an earlier day than `dayDate`. */
export function isTailRow(event: Span, dayDate: string): boolean {
  return datePart(event.start) < dayDate;
}

/** The date, minute of the day, and local datetime of `now` (a local datetime). */
export function nowWallClock(now: Now): { date: string; minutes: number; local: string } {
  return { date: datePart(now), minutes: minutesFromClock(clockPart(now)) ?? 0, local: now };
}

export type { ReflectStatus };

/** The terminal reflect state of a block, or null when it is still open. */
export function reflectState(event: ScheduleEvent): ReflectStatus | null {
  const state = event.reflect?.status;
  return state && REFLECT_STATUSES.includes(state) ? state : null;
}

/** True when the block carries a terminal reflect state. */
export function isReflected(event: ScheduleEvent): boolean {
  return reflectState(event) !== null;
}

/** True for a group row. */
export function isGroupEvent(event: { isGroup?: unknown }): boolean {
  return event.isGroup === true;
}

/** "Group · 2 activities": the tag of a group row, as the web app and the browser extension show it. */
export function groupTag(event: ScheduleEvent): string {
  const n = Array.isArray(event.taskIds) ? event.taskIds.length : 0;
  if (n === 0) return "Group";
  return `Group · ${n} ${n === 1 ? "activity" : "activities"}`;
}

/** The minutes by which the tasks of a group overfill it, or 0. */
export function groupOverMinutes(event: ScheduleEvent): number {
  const over = event.overMinutes;
  return isGroupEvent(event) && typeof over === "number" && Number.isInteger(over) && over > 0 ? over : 0;
}

/** The id of the group that holds a task on its day, or null. */
export function taskGroupId(event: ScheduleEvent): string | null {
  return typeof event.groupId === "string" && event.groupId ? event.groupId : null;
}

/** The names of the groups in `events`, by id, so a task row can name its group. */
export function groupNames(events: readonly ScheduleEvent[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const event of events) if (isGroupEvent(event)) names.set(event.id, event.name || "(untitled)");
  return names;
}

/**
 * The area and activity names of a group shield, or "" when it accepts any task.
 * An id that the read does not name is left out.
 */
export function shieldText(event: ScheduleEvent, areas: Area[], activityTypes: ActivityType[]): string {
  if (!isGroupEvent(event)) return "";
  const { areaIds, activityTypeIds } = shieldIds(event);
  const names = [
    ...areaIds.map((id) => areas.find((a) => a.id === id)?.name),
    ...activityTypeIds.map((id) => activityTypes.find((t) => t.id === id)?.name),
  ].filter((name): name is string => Boolean(name));
  return names.join(", ");
}

/** True when a group has a time shield. A read gives null for no shield (reassign#2112). */
export function hasShield(event: ScheduleEvent): boolean {
  return isGroupEvent(event) && event.accepts != null;
}

/** The Shield line of a group: "Off", the names, or "Accepts any activity" for a shield with no lists. */
export function shieldLabel(event: ScheduleEvent, areas: Area[], activityTypes: ActivityType[]): string {
  if (!hasShield(event)) return "Off";
  const names = shieldText(event, areas, activityTypes);
  if (names) return names;
  return hasShieldIds(event) ? "Areas or activity types not in the list" : "Accepts any activity";
}

/** The shield of a new or edited group from two id lists. Two empty lists give {}: a shield that accepts any block. */
export function groupAcceptsOf(areaIds: string[], activityTypeIds: string[]): GroupAccepts {
  return {
    ...(areaIds.length ? { areaIds } : {}),
    ...(activityTypeIds.length ? { activityTypeIds } : {}),
  };
}

/** The shield ids of a group read, as two lists. Empty lists accept any; `hasShield` tells if the shield is on. */
export function shieldIds(event: ScheduleEvent): { areaIds: string[]; activityTypeIds: string[] } {
  return shieldIdsOf(event.accepts);
}

/** The two id lists of an `accepts` value from a read or an AI intent; a bad shape gives empty lists. */
export function shieldIdsOf(accepts: unknown): { areaIds: string[]; activityTypeIds: string[] } {
  const field = (key: string): unknown =>
    accepts && typeof accepts === "object" ? (accepts as Record<string, unknown>)[key] : undefined;
  const ids = (list: unknown): string[] =>
    Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : [];
  return { areaIds: ids(field("areaIds")), activityTypeIds: ids(field("activityTypeIds")) };
}

/** True when the shield of the group names an id, also an id that the read cannot name. */
export function hasShieldIds(event: ScheduleEvent): boolean {
  const ids = shieldIds(event);
  return ids.areaIds.length > 0 || ids.activityTypeIds.length > 0;
}

/** True when the user ticked this day of the event done (`completedAt`). */
export function isTickedDone(event: ScheduleEvent): boolean {
  return event.taskDone === true || (typeof event.completedAt === "string" && event.completedAt.length > 0);
}

/**
 * True when the event takes planned time: a blocking event that is not a group,
 * or a task of a group of any kind (reassign#2046). A group span takes none.
 */
export function takesTime(event: ScheduleEvent): boolean {
  if (taskGroupId(event)) return true;
  return isBlockingKind(event) && !isGroupEvent(event);
}

/** True unless the block is explicitly non-blocking or a reference point. */
export function isBlockingKind(event: ScheduleEvent): boolean {
  return event.kind !== "non_blocking" && event.kind !== "reference";
}

/**
 * The block's home calendar id, or null for a Reassign-only block. The server
 * omits `calendarId` when the block follows the account default calendar.
 */
export function homeCalendarId(event: { calendarId?: string | null }, defaultId?: string | null): string | null {
  return event.calendarId === undefined ? (defaultId ?? null) : event.calendarId;
}

/** Resolve an area from its `areaId`. Works for events and backlog items. */
export function resolveArea(item: { areaId?: string | null }, areas: Area[]): Area | null {
  return item.areaId ? (areas.find((a) => a.id === item.areaId) ?? null) : null;
}

/** Resolve a project from its `projectId`. An archived project still resolves. */
export function resolveProject(item: { projectId?: string | null }, projects: Project[]): Project | null {
  return item.projectId ? (projects.find((p) => p.id === item.projectId) ?? null) : null;
}

/** The priority of an item as 1 to 4, or null for none (0, absent, or a bad value). */
export function itemPriority(item: { priority?: unknown }): Priority | null {
  return isPriority(item.priority) ? item.priority : null;
}

/** The label of an item priority ("High"), or null for none. */
export function priorityLabel(item: { priority?: unknown }): string | null {
  const p = itemPriority(item);
  return p ? PRIORITY_LABELS[p] : null;
}

// Known conferencing hosts, for the notes fallback when the API has no meeting.
const MEETING_HOSTS = [
  "zoom.us",
  "meet.google.com",
  "teams.microsoft.com",
  "teams.live.com",
  "webex.com",
  "whereby.com",
  "meet.jit.si",
  "around.co",
];

/** True when the URL host is a known conferencing domain or a subdomain of one. */
function isMeetingUrl(url: string): boolean {
  let host: string;
  try {
    // A trailing dot is the same host ("zoom.us.").
    host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return false;
  }
  return MEETING_HOSTS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/** Scan notes / source URL for a conferencing link (a fallback for synced events). */
function scrapeMeetingLink(event: ScheduleEvent): string | null {
  const urls = typeof event.notes === "string" ? event.notes.match(/https?:\/\/[^\s<>)"']+/gi) : null;
  const scraped = urls?.map((url) => url.replace(/[.,;!]+$/, "")).find(isMeetingUrl);
  if (scraped) return scraped;
  // Unlike prose, sourceUrl is a structured URL; punctuation may be part of a
  // password or path, so preserve it just like the API's meeting.url field.
  const sourceUrl = event.sourceUrl;
  return typeof sourceUrl === "string" && /^https?:\/\//i.test(sourceUrl) && isMeetingUrl(sourceUrl) ? sourceUrl : null;
}

/**
 * The block's meeting link and provider label. Prefers the API `meeting` field,
 * then falls back to a link scraped from the notes. Null when there is none.
 */
export function eventMeeting(event: ScheduleEvent): { url: string; label?: string } | null {
  const url = event.meeting?.url;
  if (typeof url === "string" && url) {
    const label = typeof event.meeting?.label === "string" ? event.meeting.label : undefined;
    return { url, label };
  }
  const scraped = scrapeMeetingLink(event);
  return scraped ? { url: scraped } : null;
}

/** The series id and date of an occurrence id (`seriesId@YYYY-MM-DD`), or null. */
export function splitOccurrenceId(id: string): { seriesId: string; date: string } | null {
  const match = /^(.+)@(\d{4}-\d{2}-\d{2})$/.exec(id);
  return match ? { seriesId: match[1], date: match[2] } : null;
}

/** Which blocks of a series an edit covers. */
export type SeriesReach = "this" | "future" | "all";

/** A form's scope value. An unknown value is "this", never a whole-series write. */
export function parseReach(value: unknown): SeriesReach {
  return value === "future" || value === "all" ? value : "this";
}

/**
 * The write target: the `@DATE` occurrence id for this block, plus
 * `scope: "future"` for later blocks, or the bare series id for all of them.
 * An occurrence that was changed on its own has the same id form.
 */
export function occurrenceTarget(id: string, reach: SeriesReach): { id: string; scope?: "future" } {
  const occurrence = splitOccurrenceId(id);
  if (!occurrence || reach === "this") return { id };
  return reach === "future" ? { id, scope: "future" } : { id: occurrence.seriesId };
}

/** True when two id lists hold the same ids, in any order. */
export function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  return a.every((id) => set.has(id));
}

// The task apps of the Reassign web app (descriptor `kind: "tasks"`).
const TASK_SOURCES = new Set(["apple_reminders", "google_tasks", "linear", "microsoft_todo", "ticktick", "todoist"]);

/**
 * True when a delete with `mode: "delete"` can also delete the task in its app.
 * The server takes only a whole event, so an occurrence id is false.
 */
export function canDeleteTask(event: ScheduleEvent): boolean {
  return !event.readOnly && TASK_SOURCES.has(event.source ?? "") && splitOccurrenceId(event.id) === null;
}

/** True when the block repeats or is one occurrence of a series. */
export function isRecurring(event: ScheduleEvent): boolean {
  return Boolean(event.recurrence || splitOccurrenceId(event.id));
}

/** Resolve an activity type from its `activityTypeId`. */
export function resolveActivity(
  item: { activityTypeId?: string | null },
  activityTypes: ActivityType[],
): ActivityType | null {
  return item.activityTypeId ? (activityTypes.find((a) => a.id === item.activityTypeId) ?? null) : null;
}

export type TodaySection = "now" | "upNext" | "later" | "done";

export interface TodayModel {
  now: Now;
  areas: Area[];
  activityTypes: ActivityType[];
  sections: Record<TodaySection, ScheduleEvent[]>;
  freeSlots: FreeSlot[];
}

/** Group a day's events into the Now / Up next / Later / Done sections. */
export function buildTodayModel(schedule: ScheduleResponse, dateISO: string): TodayModel | null {
  // Do not fall back to `schedule.days[0]` for a missing date. Borrowing another
  // day's events would render them under the wrong header and clock. Returning
  // null keeps a missing date distinct from a present-but-empty day.
  const day = schedule.days.find((d) => d.date === dateISO);
  if (!day) return null;

  const clock = nowWallClock(schedule.now);
  const nowMinutes = clock.minutes;
  const isToday = day.date === clock.date;
  const events = day.events ?? [];

  const sections: Record<TodaySection, ScheduleEvent[]> = {
    now: [],
    upNext: [],
    later: [],
    done: [],
  };

  // A non-today view has no live "now": a future day's blocks are upcoming or
  // reflected, and a past day's already-ended (still check-off-able) blocks go to
  // Done. Decorate each future event with its start once, then sort on that.
  const future: { event: ScheduleEvent; start: number }[] = [];
  for (const event of events) {
    if (isReflected(event) || isTickedDone(event)) {
      sections.done.push(event);
      continue;
    }
    const range = eventRange(event, day.date);
    if (!range) {
      future.push({ event, start: 0 });
      continue;
    }
    if (!isToday) {
      if (day.date < clock.date && (localMinutesBetween(schedule.now, event.end) ?? Infinity) <= 0) {
        sections.done.push(event); // past but unreviewed — still check-off-able
      } else {
        future.push({ event, start: range.start });
      }
      continue;
    }
    if (range.start <= nowMinutes && nowMinutes < range.end) {
      sections.now.push(event);
    } else if (range.end <= nowMinutes) {
      sections.done.push(event); // past but unreviewed — still check-off-able
    } else {
      future.push({ event, start: range.start });
    }
  }

  future.sort((a, b) => a.start - b.start);
  // A group is only a time placeholder; the real next block is an event, maybe one inside it.
  const next = future.findIndex((f) => !isGroupEvent(f.event));
  if (next >= 0) sections.upNext.push(future[next].event);
  sections.later.push(...future.filter((_, i) => i !== next).map((f) => f.event));

  return {
    now: schedule.now,
    areas: schedule.areas ?? [],
    activityTypes: schedule.activityTypes ?? [],
    sections,
    freeSlots: day.freeSlots ?? [],
  };
}

export interface DayAgenda {
  date: string;
  events: ScheduleEvent[]; // cross-midnight deduped, sorted by start
  areas: Area[];
  activityTypes: ActivityType[];
}

/**
 * One DayAgenda per requested date, from a single range response (days[]).
 * A date the server omits becomes an empty day, so it never borrows another
 * day's events. A block appears once in the shown range — on the first shown
 * date it overlaps — so a tail row drops once its id has already been emitted
 * on an earlier shown date. This holds whether the start row itself sits on a
 * shown date, on a fetched-but-hidden day, or entirely outside the fetch.
 */
export function buildRangeAgenda(schedule: ScheduleResponse, dates: string[]): DayAgenda[] {
  const days = schedule.days ?? [];
  const byDate = new Map(days.map((d) => [d.date, d]));
  const areas = schedule.areas ?? [];
  const activityTypes = schedule.activityTypes ?? [];
  // The shown dates are walked in order, so a block's first appearance is its
  // earliest shown day. Drop a tail row only when the same id was already kept
  // on an earlier shown date — a start row is always kept, and an unseen tail
  // survives (its own start row may be hidden, or sit outside the fetch).
  const seen = new Set<string>();
  return dates.map((date) => {
    const day = byDate.get(date);
    if (!day) return { date, events: [], areas, activityTypes };
    const events: ScheduleEvent[] = [];
    for (const e of (day.events ?? []).slice().sort((a, b) => a.start.localeCompare(b.start))) {
      if (isTailRow(e, date) && seen.has(e.id)) continue;
      seen.add(e.id);
      events.push(e);
    }
    return { date, events, areas, activityTypes };
  });
}

/** The area and activity names of an item, for a row's search keywords. */
export function areaActivityNames(
  item: { areaId?: string | null; activityTypeId?: string | null },
  areas: Area[],
  activityTypes: ActivityType[],
): string[] {
  const names: string[] = [];
  const area = resolveArea(item, areas);
  if (area) names.push(area.name);
  const activity = resolveActivity(item, activityTypes);
  if (activity) names.push(activity.name);
  return names;
}

/** The distinct areas and activities that appear in a day's blocks, for the filter. */
export function collectAgendaFilters(model: TodayModel): {
  areas: Area[];
  activities: ActivityType[];
} {
  const seenAreas = new Set<string>();
  const seenActivities = new Set<string>();
  const areas: Area[] = [];
  const activities: ActivityType[] = [];
  const keys: TodaySection[] = ["now", "upNext", "later", "done"];
  for (const key of keys) {
    for (const event of model.sections[key]) {
      const area = resolveArea(event, model.areas);
      if (area && !seenAreas.has(area.id)) {
        seenAreas.add(area.id);
        areas.push(area);
      }
      const activity = resolveActivity(event, model.activityTypes);
      if (activity && !seenActivities.has(activity.id)) {
        seenActivities.add(activity.id);
        activities.push(activity);
      }
    }
  }
  return { areas, activities };
}

/** True when the event matches the filter value ("all" | "area:<id>" | "activity:<id>"). */
export function eventMatchesFilter(event: ScheduleEvent, model: TodayModel, filter: string): boolean {
  if (filter === "all") return true;
  const sep = filter.indexOf(":");
  if (sep === -1) return true;
  const type = filter.slice(0, sep);
  const id = filter.slice(sep + 1);
  if (type === "area") return resolveArea(event, model.areas)?.id === id;
  if (type === "activity") return resolveActivity(event, model.activityTypes)?.id === id;
  return true;
}

/** False when the block's kind is currently hidden by a kind toggle. */
export function passesKindFilter(event: ScheduleEvent, hideNonBlocking: boolean, hideReference: boolean): boolean {
  if (hideNonBlocking && event.kind === "non_blocking") return false;
  if (hideReference && event.kind === "reference") return false;
  return true;
}

export interface MenuBarModel {
  now: Now;
  areas: Area[];
  current: ScheduleEvent | null;
  upcoming: ScheduleEvent[]; // next blocks, earliest first
  nextFree: FreeSlot | null;
  other: ScheduleEvent[]; // today's non-blocking / reference blocks, not yet ended
}

/** Current block, the next few blocks, and the next free slot for the menu bar. */
export function buildMenuBarModel(schedule: ScheduleResponse): MenuBarModel {
  const clock = nowWallClock(schedule.now);
  // Never borrow another day: its events would sit on today's clock.
  const today = schedule.days.find((d) => d.date === clock.date);
  const nowMinutes = clock.minutes;
  const dayDate = today?.date ?? clock.date;
  const live = (today?.events ?? []).filter((e) => !isReflected(e) && !isTickedDone(e));
  // Only blocks that take time drive the bar title, current, and up-next. A group
  // takes no time, but a task inside it does, also a non-blocking one.
  const events = live.filter(takesTime);

  // Non-blocking / reference blocks and groups stay out of "current" but show in
  // the popover. Keep the ones that have not ended, earliest first.
  const other = live
    .filter((e) => !takesTime(e))
    .map((e) => ({ event: e, range: eventRange(e, dayDate) }))
    .filter((x) => x.range !== null && x.range.end > nowMinutes)
    .sort((a, b) => (a.range?.start ?? 0) - (b.range?.start ?? 0))
    .slice(0, 5)
    .map((x) => x.event);

  let current: ScheduleEvent | null = null;
  const upcoming: { event: ScheduleEvent; start: number }[] = [];
  for (const event of events) {
    const range = eventRange(event, dayDate);
    if (!range) continue;
    if (range.start <= nowMinutes && nowMinutes < range.end) {
      current = event;
    } else if (range.start > nowMinutes) {
      upcoming.push({ event, start: range.start });
    }
  }
  upcoming.sort((a, b) => a.start - b.start);

  const nextFree =
    (today?.freeSlots ?? [])
      .map((slot) => ({ slot, start: eventRange(slot, dayDate)?.start ?? -1 }))
      .filter((x) => x.start >= nowMinutes)
      .sort((a, b) => a.start - b.start)[0]?.slot ?? null;

  return {
    now: schedule.now,
    areas: schedule.areas ?? [],
    current,
    upcoming: upcoming.slice(0, 3).map((u) => u.event),
    nextFree,
    other,
  };
}

/** A human label for a block's kind, for the menu-bar "Also today" group. */
export function kindLabel(event: ScheduleEvent): string {
  if (isGroupEvent(event)) return groupTag(event);
  return event.kind === "reference" ? "Reference" : "Non-blocking";
}

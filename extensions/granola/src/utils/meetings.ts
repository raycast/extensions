// Pure meeting logic shared by the widgets and the Meeting Prep command. No Raycast imports, so the
// tests can load it directly. Everything here works on plain, JSON-safe data: widgets cache their
// data as JSON, so times are epoch milliseconds or ISO strings, never Date objects.
import type { CalendarEvent } from "./granolaApi";
import type { Document, TranscriptSegment } from "./types";
import { isPersonalEmailDomain } from "./emailDomainUtils";

/** Someone on a note or a calendar event, keyed by lowercase email. */
export interface PersonRef {
  email: string;
  name: string;
  avatar?: string;
  company?: string;
  jobTitle?: string;
  /** A LinkedIn handle, as in linkedin.com/in/<handle>. */
  linkedin?: string;
}

/** The parts of a note the widgets need, small enough to cache hundreds of them. */
export interface MeetingRecord {
  id: string;
  title: string;
  createdAt: string;
  /** Start and end of the calendar event the note was made for, in epoch ms. */
  start?: number;
  end?: number;
  eventId?: string;
  recurringEventId?: string;
  /** Everyone on the note, the creator included. */
  people: PersonRef[];
  creationSource?: string;
  sharingLinkVisibility?: string;
}

/** A calendar event that counts as a meeting, with the signed-in user left out of its attendees. */
export interface Meeting {
  id: string;
  title: string;
  start: number;
  end: number;
  /** Everyone else invited, rooms left out. */
  attendees: PersonRef[];
  callUrl?: string;
  htmlLink?: string;
  recurringEventId?: string;
}

/** A person's history across your notes. */
export interface PersonHistory extends PersonRef {
  meetingCount: number;
  firstMet?: number;
  lastMeeting?: { id: string; title: string; date: number };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function emailDomain(email: string): string {
  const at = email.lastIndexOf("@");
  return at >= 0 ? email.slice(at + 1).toLowerCase() : "";
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Epoch ms for a timed calendar date, or undefined for all-day or unreadable dates. */
export function eventTime(time: { dateTime?: string } | undefined): number | undefined {
  if (!time?.dateTime) return undefined;
  const ms = Date.parse(time.dateTime);
  return Number.isFinite(ms) ? ms : undefined;
}

/** Shown for events and notes without a title. */
export const UNTITLED = "Untitled meeting";
// Titles that say nothing about the meeting: ours, and Granola's name for a note not yet titled.
const PLACEHOLDER_TITLES = new Set([UNTITLED, "New note", "Untitled"].map((title) => title.toLowerCase()));

/**
 * Whether two titles name the same meeting, ignoring case. Untitled ones never match, so two
 * unrelated meetings without a title aren't taken for the same meeting or the same series.
 */
export function sameTitle(a: string, b: string): boolean {
  const title = a.trim().toLowerCase();
  return !!title && !PLACEHOLDER_TITLES.has(title) && title === b.trim().toLowerCase();
}

/** When a note's meeting happened: its calendar start, or when the note was created. */
export function recordTime(record: MeetingRecord): number {
  return record.start ?? Date.parse(record.createdAt);
}

// --- Teammates ---------------------------------------------------------------------------------

/** Your work email domain, or undefined when you sign in with a personal address such as Gmail. */
export function teammateDomain(selfEmail: string | undefined): string | undefined {
  const domain = selfEmail ? emailDomain(normalizeEmail(selfEmail)) : "";
  return domain && !isPersonalEmailDomain(domain) ? domain : undefined;
}

export function isTeammate(email: string, domain: string | undefined): boolean {
  return !!domain && emailDomain(email) === domain;
}

/**
 * Leaves teammates out when asked to, unless that would leave nobody: an internal meeting still
 * shows its people rather than an empty card.
 */
export function withoutTeammates<T extends { email: string }>(
  people: T[],
  domain: string | undefined,
  hide: boolean,
): T[] {
  if (!hide || !domain) return people;
  const outside = people.filter((person) => !isTeammate(person.email, domain));
  return outside.length > 0 ? outside : people;
}

// --- Notes -------------------------------------------------------------------------------------

function mergePerson(people: Map<string, PersonRef>, next: PersonRef) {
  const existing = people.get(next.email);
  if (!existing) {
    people.set(next.email, next);
    return;
  }
  // Keep the richest details: the calendar knows names, Granola's enrichment knows the rest.
  people.set(next.email, {
    email: next.email,
    name: existing.name && existing.name !== existing.email.split("@")[0] ? existing.name : next.name,
    avatar: existing.avatar ?? next.avatar,
    company: existing.company ?? next.company,
    jobTitle: existing.jobTitle ?? next.jobTitle,
    linkedin: existing.linkedin ?? next.linkedin,
  });
}

/** Reads a creator or attendee from a note's `people`, which comes from Granola's enrichment. */
export function personFromNote(value: unknown): PersonRef | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as {
    name?: unknown;
    email?: unknown;
    details?: {
      person?: {
        name?: { fullName?: unknown };
        avatar?: unknown;
        linkedin?: { handle?: unknown };
        employment?: { name?: unknown; title?: unknown };
      };
      company?: { name?: unknown };
    };
  };
  const email = normalizeEmail(raw.email);
  if (!email.includes("@")) return undefined;
  const person = raw.details?.person;
  return {
    email,
    name: text(raw.name) ?? text(person?.name?.fullName) ?? email.split("@")[0],
    avatar: text(person?.avatar),
    company: text(raw.details?.company?.name) ?? text(person?.employment?.name),
    jobTitle: text(person?.employment?.title),
    linkedin: text(person?.linkedin?.handle),
  };
}

function personFromEvent(attendee: NonNullable<CalendarEvent["attendees"]>[number]): PersonRef | undefined {
  const email = normalizeEmail(attendee.email);
  if (!email.includes("@")) return undefined;
  return { email, name: text(attendee.displayName) ?? email.split("@")[0] };
}

export function toMeetingRecord(doc: Document): MeetingRecord {
  const people = new Map<string, PersonRef>();
  const notePeople = doc.people;
  if (notePeople) {
    const creator = personFromNote(notePeople.creator);
    if (creator) mergePerson(people, creator);
    for (const attendee of Array.isArray(notePeople.attendees) ? notePeople.attendees : []) {
      const person = personFromNote(attendee);
      if (person) mergePerson(people, person);
    }
  }
  const event =
    doc.google_calendar_event && typeof doc.google_calendar_event === "object" ? doc.google_calendar_event : null;
  for (const attendee of Array.isArray(event?.attendees) ? event.attendees : []) {
    // You, even under another address than your Granola email, aren't one of the people you met.
    if (attendee?.resource || attendee?.self) continue;
    const person = personFromEvent(attendee);
    if (person) mergePerson(people, person);
  }
  const start = eventTime(event?.start);
  const end = eventTime(event?.end);
  return {
    id: doc.id,
    title: text(doc.title) ?? UNTITLED,
    createdAt: doc.created_at,
    start,
    end: start !== undefined && end !== undefined && end > start ? end : undefined,
    eventId: text(event?.id),
    recurringEventId: text(event?.recurringEventId),
    people: Array.from(people.values()),
    creationSource: text(doc.creation_source),
    sharingLinkVisibility: text(doc.sharing_link_visibility),
  };
}

/** Everyone you've met in your notes, with how often and when you last met. */
export function buildPeopleIndex(records: MeetingRecord[], selfEmail?: string): Map<string, PersonHistory> {
  const self = normalizeEmail(selfEmail);
  const index = new Map<string, PersonHistory>();
  for (const record of records) {
    const date = recordTime(record);
    if (!Number.isFinite(date)) continue;
    for (const person of record.people) {
      if (person.email === self) continue;
      const existing = index.get(person.email);
      if (!existing) {
        index.set(person.email, {
          ...person,
          meetingCount: 1,
          firstMet: date,
          lastMeeting: { id: record.id, title: record.title, date },
        });
        continue;
      }
      existing.meetingCount += 1;
      existing.avatar ??= person.avatar;
      existing.company ??= person.company;
      existing.jobTitle ??= person.jobTitle;
      existing.linkedin ??= person.linkedin;
      if (existing.firstMet === undefined || date < existing.firstMet) existing.firstMet = date;
      if (!existing.lastMeeting || date > existing.lastMeeting.date) {
        existing.lastMeeting = { id: record.id, title: record.title, date };
      }
    }
  }
  return index;
}

// --- Calendar ----------------------------------------------------------------------------------

// Granola hides these too: they're on the calendar, but nobody takes notes in them.
const NON_MEETING_TYPES = new Set(["outOfOffice", "focusTime", "workingLocation", "birthday", "fromGmail"]);
const CALL_HOSTS =
  /https:\/\/[^\s"'<>]*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|webex\.com|whereby\.com|around\.co|chime\.aws|gotomeeting\.com)[^\s"'<>]*/i;

/** The link to join an event's call: Meet, the conference entry point, or a known call link. */
export function callUrl(event: CalendarEvent): string | undefined {
  if (text(event.hangoutLink)) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find((entry) => entry?.entryPointType === "video" && entry.uri);
  if (video?.uri?.startsWith("https://")) return video.uri;
  for (const field of [event.location, event.description]) {
    const match = typeof field === "string" ? field.match(CALL_HOSTS) : null;
    if (match) return match[0].replace(/&amp;/g, "&");
  }
  return undefined;
}

/** Longer than a working day, such as a multi-day offsite entered with times: not a meeting. */
const LONGEST_MEETING = 12 * HOUR;

/**
 * Turns calendar events into meetings, sorted by start: timed events you haven't declined, with at
 * least one other person unless `includeSolo` is set. Duplicates from several calendars collapse.
 */
export function toMeetings(
  events: CalendarEvent[],
  options: { selfEmail?: string; includeSolo?: boolean } = {},
): Meeting[] {
  const self = normalizeEmail(options.selfEmail);
  const byKey = new Map<string, Meeting>();
  for (const event of events) {
    if (!event || typeof event !== "object") continue;
    if (event.status === "cancelled") continue;
    if (event.eventType && NON_MEETING_TYPES.has(event.eventType)) continue;
    const start = eventTime(event.start);
    const end = eventTime(event.end);
    if (start === undefined || end === undefined || end <= start || end - start > LONGEST_MEETING) continue;
    const attendees = Array.isArray(event.attendees) ? event.attendees : [];
    const isSelf = (attendee: (typeof attendees)[number]) =>
      attendee?.self === true || (!!self && normalizeEmail(attendee?.email) === self);
    if (attendees.some((attendee) => isSelf(attendee) && attendee.responseStatus === "declined")) continue;
    const others = attendees
      .filter((attendee) => attendee && !attendee.resource && !isSelf(attendee))
      .map(personFromEvent)
      .filter((person): person is PersonRef => !!person);
    if (others.length === 0 && !options.includeSolo) continue;
    const title = text(event.summary) ?? UNTITLED;
    const key = `${title}|${start}`;
    // The same meeting on several calendars: keep the copy that lists the most people, rather than
    // a busy block a calendar-sync tool copied without the guests.
    const existing = byKey.get(key);
    if (existing && existing.attendees.length >= others.length) {
      existing.callUrl ??= callUrl(event);
      continue;
    }
    byKey.set(key, {
      id: text(event.id) ?? key,
      title,
      start,
      end,
      attendees: others,
      callUrl: callUrl(event) ?? existing?.callUrl,
      htmlLink: text(event.htmlLink),
      recurringEventId: text(event.recurringEventId),
    });
  }
  return Array.from(byKey.values()).sort((a, b) => a.start - b.start || a.end - b.end);
}

/**
 * The meetings Meeting Prep offers: meetings with others that haven't ended and start within
 * `days`. Next Meeting can show events without other people, so the event a widget asked for is
 * kept even then, and the command opens on the meeting the card showed.
 */
export function prepMeetings(
  events: CalendarEvent[],
  options: { selfEmail?: string; now: number; days: number; eventId?: string },
): Meeting[] {
  const { selfEmail, now, eventId } = options;
  return toMeetings(events, { selfEmail, includeSolo: true }).filter(
    (meeting) =>
      meeting.end > now &&
      meeting.start < now + options.days * DAY &&
      (meeting.attendees.length > 0 || meeting.id === eventId),
  );
}

/** How soon before its start a meeting takes over from one that's still on. */
export const STARTING_SOON = 10 * MINUTE;

/**
 * The meeting to show, from meetings sorted by start: one starting within 10 minutes, so a longer
 * meeting that's still on doesn't hide your next call; else the one on now that started last; else
 * the next one.
 */
export function focusMeeting<T extends { start: number; end: number }>(meetings: T[], now: number): T | undefined {
  const live = meetings.filter((meeting) => meeting.end > now);
  const soon = live.find((meeting) => meeting.start > now && meeting.start - now <= STARTING_SOON);
  const current = live.filter((meeting) => meeting.start <= now).pop();
  return soon ?? current ?? live[0];
}

/** The note for a meeting: one made from the same event, or one with its title from around then. */
export function findNoteForMeeting(
  records: MeetingRecord[],
  meeting: Pick<Meeting, "id" | "title" | "start">,
): MeetingRecord | undefined {
  const byEvent = records.find(
    (record) =>
      record.eventId === meeting.id && (record.start === undefined || Math.abs(record.start - meeting.start) < DAY),
  );
  if (byEvent) return byEvent;
  return records.find(
    (record) =>
      sameTitle(record.title, meeting.title) &&
      // A note made for another event belongs to that event, such as an earlier standup the same
      // morning, unless it's this meeting's copy on another calendar: same title, same start.
      (!record.eventId || record.start === meeting.start) &&
      Math.abs(recordTime(record) - meeting.start) < 12 * HOUR,
  );
}

/**
 * The notes that are history for a meeting: ones that have already happened, leaving out the
 * meeting's own note so that a note opened during a call doesn't count as having met before.
 */
export function earlierNotes(
  records: MeetingRecord[],
  meeting: Pick<Meeting, "id" | "title" | "start">,
  now: number,
): MeetingRecord[] {
  const own = findNoteForMeeting(records, meeting);
  return records.filter((record) => record.id !== own?.id && recordTime(record) <= now);
}

export interface RelatedNote {
  record: MeetingRecord;
  /** Notes from the same recurring series, or with the same title, which is how Granola links them. */
  sameSeries: boolean;
  /** People on this meeting who were also on the note. */
  shared: PersonRef[];
}

/**
 * Earlier notes worth reading before a meeting: the same series first, then notes shared with the
 * most of its attendees, newest first. Teammates don't count towards sharing when `domain` is given,
 * unless the meeting has no one else, so a colleague on every call doesn't make every note related.
 */
export function relatedNotes(
  records: MeetingRecord[],
  meeting: Pick<Meeting, "id" | "title" | "start" | "attendees" | "recurringEventId">,
  options: { now: number; domain?: string; selfEmail?: string; limit?: number },
): RelatedNote[] {
  const self = normalizeEmail(options.selfEmail);
  const relevant = withoutTeammates(
    meeting.attendees.filter((person) => person.email !== self),
    options.domain,
    true,
  );
  const emails = new Set(relevant.map((person) => person.email));
  const related: RelatedNote[] = [];
  for (const record of earlierNotes(records, meeting, options.now)) {
    const sameSeries =
      (!!meeting.recurringEventId && record.recurringEventId === meeting.recurringEventId) ||
      sameTitle(record.title, meeting.title);
    const shared = relevant.filter(
      (person) => emails.has(person.email) && record.people.some((p) => p.email === person.email),
    );
    if (!sameSeries && shared.length === 0) continue;
    related.push({ record, sameSeries, shared });
  }
  related.sort(
    (a, b) =>
      Number(b.sameSeries) - Number(a.sameSeries) ||
      b.shared.length - a.shared.length ||
      recordTime(b.record) - recordTime(a.record),
  );
  return related.slice(0, options.limit ?? 20);
}

// --- This week ---------------------------------------------------------------------------------

export function weekBounds(now: number, weekStartsOn: 0 | 1): { start: number; end: number } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const back = (start.getDay() - weekStartsOn + 7) % 7;
  start.setDate(start.getDate() - back);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { start: start.getTime(), end: end.getTime() };
}

export interface WeekStats {
  weekStart: number;
  /**
   * Meetings this week that have started: those on your calendar, with a note or not, and notes
   * from meetings that weren't on it.
   */
  meetingsDone: number;
  /** Meetings on your calendar this week that haven't started. */
  meetingsAhead: number;
  /** Time in meetings so far this week. */
  hoursDone: number;
  /** Time in meetings still to come this week, the rest of one that's on now included. */
  hoursAhead: number;
  /**
   * Notes this week from meetings that weren't on the calendar and have no meeting times (none, or
   * an event spanning days), so they aren't in the hours.
   */
  untimedNotes: number;
  /** People you met this week: in your notes, and invited to meetings on your calendar that have started. */
  people: number;
  /**
   * People you met this week with no earlier note or calendar meeting with them, or undefined when
   * the loaded notes don't reach back before the week, so nobody can be told apart as new.
   */
  newPeople?: number;
  /** When not every note was loaded: how far back `newPeople` looked for an earlier meeting. */
  newPeopleSince?: number;
}

export function computeWeekStats(input: {
  records: MeetingRecord[];
  meetings: Meeting[];
  now: number;
  weekStartsOn: 0 | 1;
  selfEmail?: string;
  /** Your work domain when teammates should be left out of the people counts. */
  hideDomain?: string;
  /** When not every note was loaded, the time of the oldest that was (see MeetingHistory). */
  historySince?: number;
}): WeekStats {
  const { records, meetings, now } = input;
  const { start: weekStart, end: weekEnd } = weekBounds(now, input.weekStartsOn);
  const self = normalizeEmail(input.selfEmail);
  const thisWeek = records.filter((record) => {
    const time = recordTime(record);
    return time >= weekStart && time <= now;
  });

  // The calendar is the schedule, whether or not you took notes: meetings count from it, and a
  // note only adds a meeting when it isn't for one that's on the calendar.
  const inWeek = meetings.filter((meeting) => meeting.start >= weekStart && meeting.start < weekEnd);
  const started = inWeek.filter((meeting) => meeting.start <= now);
  const ahead = inWeek.filter((meeting) => meeting.start > now);
  // Every note for a calendar meeting belongs to it, a second one included, so none adds a meeting.
  const unscheduled = thisWeek.filter((record) => !inWeek.some((meeting) => findNoteForMeeting([record], meeting)));

  // Time so far in meetings that have started; the rest of one that's on now is still ahead.
  let hoursDone = started.reduce((sum, meeting) => sum + (Math.min(meeting.end, now) - meeting.start) / HOUR, 0);
  let untimedNotes = 0;
  for (const record of unscheduled) {
    // A note from an event spanning days, like an offsite, isn't a meeting's worth of time either.
    if (record.start !== undefined && record.end !== undefined && record.end - record.start <= LONGEST_MEETING) {
      hoursDone += (Math.min(record.end, now) - record.start) / HOUR;
    } else {
      untimedNotes += 1;
    }
  }
  const hoursAhead = inWeek
    .filter((meeting) => meeting.end > now)
    .reduce((sum, meeting) => sum + (Math.min(meeting.end, weekEnd) - Math.max(meeting.start, now)) / HOUR, 0);

  const counts = (email: string) => email !== self && !isTeammate(email, input.hideDomain);
  const met = new Set(
    [
      ...thisWeek.flatMap((record) => record.people.map((person) => person.email)),
      ...started.flatMap((meeting) => meeting.attendees.map((person) => person.email)),
    ].filter(counts),
  );
  // New means met this week, counted the same way as People, with no note or calendar meeting with
  // them before it. It's only as good as how far back the notes go; the calendar reaches two weeks.
  const { historySince } = input;
  let newPeople: number | undefined;
  if (historySince === undefined || historySince < weekStart) {
    const metBefore = new Set([
      ...records
        .filter((record) => recordTime(record) < weekStart)
        .flatMap((record) => record.people.map((person) => person.email)),
      ...meetings
        .filter((meeting) => meeting.start < weekStart)
        .flatMap((meeting) => meeting.attendees.map((person) => person.email)),
    ]);
    newPeople = Array.from(met).filter((email) => !metBefore.has(email)).length;
  }

  return {
    weekStart,
    meetingsDone: started.length + unscheduled.length,
    meetingsAhead: ahead.length,
    hoursDone,
    hoursAhead,
    untimedNotes,
    people: met.size,
    newPeople,
    newPeopleSince: historySince,
  };
}

// --- Talk time ---------------------------------------------------------------------------------

export interface TalkTime {
  /** Time on your microphone. */
  mineMs: number;
  /** Time on system audio: everyone else on the call. */
  othersMs: number;
}

/**
 * How long you and everyone else spoke, from the transcript's audio sources. Granola transcribes
 * your microphone and your computer's audio separately, so "microphone" is you on a call.
 */
export function talkTime(segments: TranscriptSegment[]): TalkTime {
  let mineMs = 0;
  let othersMs = 0;
  for (const segment of segments) {
    const start = Date.parse(segment?.start_timestamp);
    const end = Date.parse(segment?.end_timestamp);
    const length = end - start;
    // Skip unreadable or implausible segments rather than letting one skew the share.
    if (!Number.isFinite(length) || length <= 0 || length > 10 * MINUTE) continue;
    if (segment.source === "microphone") mineMs += length;
    else if (segment.source === "system") othersMs += length;
  }
  return { mineMs, othersMs };
}

/** When the last words in a transcript ended, in epoch ms, or undefined if none can be read. */
export function lastSpokenAt(segments: TranscriptSegment[]): number | undefined {
  let last: number | undefined;
  for (const segment of segments) {
    const end = Date.parse(segment?.end_timestamp);
    if (Number.isFinite(end) && (last === undefined || end > last)) last = end;
  }
  return last;
}

/** How long a transcript must be quiet, past the scheduled end, before its meeting counts as over. */
const QUIET_AFTER_MEETING = 30 * MINUTE;

/**
 * Whether a note's talk time won't change any more, so it can be kept rather than loaded again.
 * The transcript decides, not the calendar: calls run over, and notes without an event have no end.
 * A note without a transcript is only settled once it's a day old, in case recording starts later.
 */
export function talkTimeSettled(record: MeetingRecord, lastSpoken: number | undefined, now: number): boolean {
  const scheduledEnd = record.end ?? 0;
  if (lastSpoken === undefined) {
    const created = Date.parse(record.createdAt);
    return Math.max(scheduledEnd, Number.isFinite(created) ? created : now) < now - DAY;
  }
  return Math.max(scheduledEnd, lastSpoken) < now - QUIET_AFTER_MEETING;
}

/**
 * Your share of the talking, or undefined when it can't be told: too short, or only one audio
 * source, as in an in-person meeting where everyone is on your microphone.
 */
export function talkShare(talk: TalkTime): number | undefined {
  const total = talk.mineMs + talk.othersMs;
  if (total < MINUTE || talk.mineMs === 0 || talk.othersMs === 0) return undefined;
  return talk.mineMs / total;
}

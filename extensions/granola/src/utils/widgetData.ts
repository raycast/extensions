// What each widget loads, shaped for the card. Results must be JSON-safe: widgets cache them.
import {
  loadCalendarEvents,
  loadMeetingHistory,
  loadMeetingRecords,
  loadSelfEmail,
  loadTalkTimes,
  NotesOptions,
  RECENT_NOTES,
  WIDGET_NOTES,
} from "./meetingData";
import {
  buildPeopleIndex,
  computeWeekStats,
  earlierNotes,
  findNoteForMeeting,
  isTeammate,
  Meeting,
  PersonHistory,
  PersonRef,
  recordTime,
  talkShare,
  teammateDomain,
  toMeetings,
  WeekStats,
} from "./meetings";

const DAY = 24 * 60 * 60_000;

export interface PrepAttendee extends PersonRef {
  meetingCount: number;
  lastMeeting?: PersonHistory["lastMeeting"];
  isTeammate: boolean;
}

export interface UpcomingMeeting extends Omit<Meeting, "attendees"> {
  attendees: PrepAttendee[];
  /** The Granola note already made for this meeting, if any. */
  noteId?: string;
}

/** The meeting on now and the ones after it in the coming week, with each attendee's history. */
export async function loadUpcomingMeetings(options: {
  includeSolo: boolean;
  notes: Omit<NotesOptions, "signal">;
  signal?: AbortSignal;
}): Promise<{ meetings: UpcomingMeeting[]; teammateDomain?: string }> {
  const [events, records, selfEmail] = await Promise.all([
    loadCalendarEvents(options.signal),
    loadMeetingRecords({ ...options.notes, signal: options.signal }),
    loadSelfEmail(options.signal),
  ]);
  const now = Date.now();
  const domain = teammateDomain(selfEmail);
  const meetings = toMeetings(events, { selfEmail, includeSolo: options.includeSolo })
    .filter((meeting) => meeting.end > now && meeting.start < now + 7 * DAY)
    // A card shows one meeting at a time; a dozen covers a long day without re-fetching.
    .slice(0, 12);
  return {
    teammateDomain: domain,
    meetings: meetings.map((meeting) => {
      // Per meeting, so the meeting's own note doesn't count as having met before.
      const people = buildPeopleIndex(earlierNotes(records, meeting, now), selfEmail);
      return {
        ...meeting,
        noteId: findNoteForMeeting(records, meeting)?.id,
        attendees: meeting.attendees.map((person) => {
          const history = people.get(person.email);
          return {
            ...person,
            // Calendars often have only the email; Granola's notes may know the full name.
            name: history?.name && person.name === person.email.split("@")[0] ? history.name : person.name,
            avatar: history?.avatar,
            company: history?.company,
            jobTitle: history?.jobTitle,
            linkedin: history?.linkedin,
            meetingCount: history?.meetingCount ?? 0,
            lastMeeting: history?.lastMeeting,
            isTeammate: isTeammate(person.email, domain),
          };
        }),
      };
    }),
  };
}

export const loadNextMeetings = (includeSolo: boolean) => loadUpcomingMeetings({ includeSolo, notes: RECENT_NOTES });
export const loadPrepMeetings = () => loadUpcomingMeetings({ includeSolo: false, notes: WIDGET_NOTES });

export interface WeekCard extends WeekStats {
  teammateDomain?: string;
}

export async function loadWeekCard(weekStartsOn: 0 | 1, hideTeammates: boolean): Promise<WeekCard> {
  const [events, history, selfEmail] = await Promise.all([
    loadCalendarEvents(),
    loadMeetingHistory(WIDGET_NOTES),
    loadSelfEmail(),
  ]);
  const domain = teammateDomain(selfEmail);
  const meetings = toMeetings(events, { selfEmail });
  const stats = computeWeekStats({
    records: history.records,
    historySince: history.since,
    meetings,
    now: Date.now(),
    weekStartsOn,
    selfEmail,
    hideDomain: hideTeammates ? domain : undefined,
  });
  return { ...stats, teammateDomain: hideTeammates ? domain : undefined };
}

export interface TalkTimeMeeting {
  id: string;
  title: string;
  date: number;
  mineMs: number;
  othersMs: number;
}

export interface TalkTimeCard {
  /** Recent meetings with call audio on both sides, newest first. */
  meetings: TalkTimeMeeting[];
  /** Recent meetings with a transcript but only one audio source, such as in person. */
  oneSided: number;
  /** Transcripts that couldn't be loaded this time. */
  failed: number;
  /** The newest recent note, for the card's primary action. */
  latestNoteId?: string;
}

/** How many recent meetings to look at, so the first load fetches a bounded number of transcripts. */
const TALK_TIME_CANDIDATES = 8;

export async function loadTalkTimeCard(): Promise<TalkTimeCard> {
  const records = await loadMeetingRecords(RECENT_NOTES);
  const now = Date.now();
  const recent = records
    .filter((record) => {
      const time = recordTime(record);
      return time <= now && time > now - 7 * DAY;
    })
    .sort((a, b) => recordTime(b) - recordTime(a))
    .slice(0, TALK_TIME_CANDIDATES);
  const { byNote, failed, error } = await loadTalkTimes(recent);
  // Nothing loaded at all: show the error rather than an empty "no calls" card.
  if (error && failed === recent.length) throw error;
  const meetings: TalkTimeMeeting[] = [];
  let oneSided = 0;
  for (const record of recent) {
    const talk = byNote[record.id];
    if (!talk) continue;
    if (talkShare(talk) === undefined) {
      if (talk.mineMs + talk.othersMs > 0) oneSided += 1;
      continue;
    }
    meetings.push({ id: record.id, title: record.title, date: recordTime(record), ...talk });
  }
  return { meetings, oneSided, failed, latestNoteId: recent[0]?.id };
}

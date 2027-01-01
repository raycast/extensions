import { Action, ActionPanel, Color, Detail, Icon, Keyboard, LaunchProps, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode, useMemo, useRef, useState } from "react";
import { NoteListItem } from "./components/NoteComponents";
import Unresponsive from "./templates/unresponsive";
import {
  attendeeSummary,
  formatAgo,
  formatTime,
  formatWhen,
  linkedInUrl,
  noHistoryLabel,
  openNote,
  personIcon,
  startNote,
} from "./utils/format";
import { chatWithDocuments } from "./utils/granolaApi";
import { COMMAND_NOTES, loadCalendarEvents, loadMeetingHistory, loadSelfEmail } from "./utils/meetingData";
import {
  buildPeopleIndex,
  earlierNotes,
  emailDomain,
  findNoteForMeeting,
  focusMeeting,
  isTeammate,
  Meeting,
  MeetingRecord,
  PersonHistory,
  PersonRef,
  prepMeetings,
  recordTime,
  RelatedNote,
  relatedNotes,
  teammateDomain,
} from "./utils/meetings";
import { Doc } from "./utils/types";
import { withGranolaAuth } from "./utils/withGranolaAuth";

/** How many earlier notes the prep brief reads. */
const BRIEF_NOTES = 10;

interface MeetingPrepContext {
  /** The calendar event to prepare for, from a widget. */
  eventId?: string;
}

type Attendee = PersonRef & Partial<PersonHistory>;

async function loadPrepData(eventId?: string) {
  const [events, history, selfEmail] = await Promise.all([
    loadCalendarEvents(),
    loadMeetingHistory(COMMAND_NOTES),
    loadSelfEmail(),
  ]);
  const meetings = prepMeetings(events, { selfEmail, now: Date.now(), days: 7, eventId });
  // historySince: when not every note loaded, how far back they reach, so a missing note isn't
  // taken as proof of a first meeting.
  return { meetings, records: history.records, historySince: history.since, selfEmail };
}

/** NoteListItem works on the note list's Doc shape; a record has what it reads. */
function toDoc(record: MeetingRecord): Doc {
  return {
    id: record.id,
    title: record.title,
    created_at: record.createdAt,
    creation_source: record.creationSource ?? "",
    public: false,
    sharing_link_visibility: record.sharingLinkVisibility ?? "",
  };
}

export default withGranolaAuth(MeetingPrepCommand);

function MeetingPrepCommand(props: LaunchProps<{ launchContext?: MeetingPrepContext }>) {
  const {
    data: loaded,
    isLoading,
    error,
    revalidate,
  } = usePromise(loadPrepData, [props.launchContext?.eventId], {
    failureToastOptions: { title: "Couldn't load your meetings" },
  });
  // usePromise drops its data when a refresh fails. Keep showing what was loaded; the toast says why.
  const lastLoaded = useRef(loaded);
  if (loaded) lastLoaded.current = loaded;
  const data = loaded ?? lastLoaded.current;
  const [selectedId, setSelectedId] = useState<string | undefined>(props.launchContext?.eventId);

  const now = Date.now();
  const meetings = data?.meetings ?? [];
  const meeting = meetings.find((m) => m.id === selectedId) ?? focusMeeting(meetings, now);

  const prep = useMemo(() => {
    if (!data || !meeting) return undefined;
    const domain = teammateDomain(data.selfEmail);
    // Only notes from before now, without this meeting's own note, count as having met.
    const people = buildPeopleIndex(earlierNotes(data.records, meeting, now), data.selfEmail);
    const attendees: Attendee[] = meeting.attendees.map((person) => {
      const history = people.get(person.email);
      return history
        ? { ...history, name: person.name === person.email.split("@")[0] ? history.name : person.name }
        : person;
    });
    const byHistory = (a: Attendee, b: Attendee) => (b.lastMeeting?.date ?? 0) - (a.lastMeeting?.date ?? 0);
    return {
      outside: attendees.filter((person) => !isTeammate(person.email, domain)).sort(byHistory),
      teammates: attendees.filter((person) => isTeammate(person.email, domain)).sort(byHistory),
      note: findNoteForMeeting(data.records, meeting),
      related: relatedNotes(data.records, meeting, { now, domain, selfEmail: data.selfEmail, limit: 25 }),
    };
  }, [data, meeting?.id]);

  if (error && !data) {
    return <Unresponsive context="meeting-prep" error={error} onRetry={revalidate} isLoading={isLoading} />;
  }

  const meetingActions = meeting ? (
    <>
      <Action.Push
        title="Write Prep Brief"
        icon={Icon.Stars}
        target={<PrepBrief meeting={meeting} related={prep?.related ?? []} />}
      />
      {meeting.callUrl ? <Action.OpenInBrowser title="Join Call" icon={Icon.Video} url={meeting.callUrl} /> : null}
      {prep?.note ? (
        <Action title="Open Note in Granola" icon={Icon.Document} onAction={() => openNote(prep.note!.id)} />
      ) : (
        <Action title="Start Note in Granola" icon={Icon.Plus} onAction={startNote} />
      )}
      {meeting.attendees.length > 0 ? (
        <Action.CopyToClipboard
          title="Copy Attendee Emails"
          content={meeting.attendees.map((person) => person.email).join(", ")}
          shortcut={Keyboard.Shortcut.Common.Copy}
        />
      ) : null}
      {meeting.htmlLink ? (
        <Action.OpenInBrowser title="Open in Google Calendar" icon={Icon.Calendar} url={meeting.htmlLink} />
      ) : null}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={revalidate}
      />
    </>
  ) : null;

  const sameSeries = prep?.related.filter((note) => note.sameSeries) ?? [];
  const withPeople = prep?.related.filter((note) => !note.sameSeries) ?? [];

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder="Filter people and notes..."
      searchBarAccessory={
        meetings.length > 0 ? (
          <List.Dropdown tooltip="Meeting" value={meeting?.id} onChange={setSelectedId}>
            {meetings.map((m) => (
              <List.Dropdown.Item
                key={m.id}
                value={m.id}
                title={`${m.start <= now ? "Now" : formatWhen(m.start, now)} · ${m.title}`}
              />
            ))}
          </List.Dropdown>
        ) : undefined
      }
    >
      {isLoading || meetings.length > 0 ? null : (
        // Only once loaded, so it doesn't flash before the meetings arrive, and only without meetings:
        // a search that matches nothing gets Raycast's own "No Results".
        <List.EmptyView
          icon={Icon.Calendar}
          title="No Upcoming Meetings"
          description="Meetings with others in the next 7 days show up here."
        />
      )}
      {meeting ? (
        <List.Section title="Meeting">
          <List.Item
            icon={meeting.start <= now ? { source: Icon.Dot, tintColor: Color.Green } : Icon.Calendar}
            title={meeting.title}
            subtitle={`${meeting.start <= now ? "Now" : formatWhen(meeting.start, now)} – ${formatTime(meeting.end)}`}
            accessories={[
              { text: attendeeSummary(meeting.attendees, 3) },
              { icon: Icon.TwoPeople, text: String(meeting.attendees.length), tooltip: "Invited" },
            ]}
            actions={<ActionPanel>{meetingActions}</ActionPanel>}
          />
        </List.Section>
      ) : null}
      {prep && prep.outside.length > 0 ? (
        <List.Section title={prep.teammates.length > 0 ? "Guests" : "People"} subtitle={String(prep.outside.length)}>
          {prep.outside.map((person) => (
            <AttendeeItem
              key={person.email}
              person={person}
              records={data?.records ?? []}
              historySince={data?.historySince}
              meetingActions={meetingActions}
            />
          ))}
        </List.Section>
      ) : null}
      {prep && prep.teammates.length > 0 ? (
        <List.Section title="Teammates" subtitle={String(prep.teammates.length)}>
          {prep.teammates.map((person) => (
            <AttendeeItem
              key={person.email}
              person={person}
              records={data?.records ?? []}
              historySince={data?.historySince}
              meetingActions={meetingActions}
            />
          ))}
        </List.Section>
      ) : null}
      {sameSeries.length > 0 ? (
        <List.Section title="Earlier in This Series" subtitle={String(sameSeries.length)}>
          {sameSeries.map((note) => (
            <NoteListItem key={note.record.id} doc={toDoc(note.record)} />
          ))}
        </List.Section>
      ) : null}
      {withPeople.length > 0 ? (
        <List.Section title="Earlier with These People" subtitle={String(withPeople.length)}>
          {withPeople.map((note) => (
            <NoteListItem key={note.record.id} doc={toDoc(note.record)} />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}

function AttendeeItem({
  person,
  records,
  historySince,
  meetingActions,
}: {
  person: Attendee;
  records: MeetingRecord[];
  historySince?: number;
  meetingActions: ReactNode;
}) {
  const last = person.lastMeeting;
  const noHistory = noHistoryLabel(historySince);
  const role = [person.jobTitle, person.company].filter(Boolean).join(" · ");
  return (
    <List.Item
      icon={personIcon(person)}
      title={person.name}
      subtitle={role || emailDomain(person.email)}
      keywords={[person.email, person.company ?? ""].filter(Boolean)}
      accessories={
        last
          ? [
              { text: `${person.meetingCount} ${person.meetingCount === 1 ? "meeting" : "meetings"}` },
              { text: formatAgo(last.date), tooltip: `Last met: ${last.title}` },
            ]
          : [
              {
                tag: { value: noHistory.text, color: noHistory.isFirst ? Color.Green : Color.SecondaryText },
                tooltip: noHistory.tooltip,
              },
            ]
      }
      actions={
        <ActionPanel>
          {last ? (
            <>
              <Action title="Open Last Meeting" icon={Icon.Document} onAction={() => openNote(last.id)} />
              <Action.Push
                title="Show Meetings Together"
                icon={Icon.List}
                target={<PersonNotes person={person} records={records} />}
              />
            </>
          ) : null}
          <ActionPanel.Section title="Contact">
            <Action.CopyToClipboard title="Copy Email" content={person.email} />
            <Action.OpenInBrowser title="Send Email" icon={Icon.Envelope} url={`mailto:${person.email}`} />
            {person.linkedin ? (
              // eslint-disable-next-line @raycast/prefer-title-case -- LinkedIn is the official spelling
              <Action.OpenInBrowser title="Open LinkedIn" icon={Icon.Link} url={linkedInUrl(person.linkedin)} />
            ) : null}
          </ActionPanel.Section>
          <ActionPanel.Section title="Meeting">{meetingActions}</ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

function PersonNotes({ person, records }: { person: Attendee; records: MeetingRecord[] }) {
  const notes = records
    .filter((record) => record.people.some((p) => p.email === person.email))
    .sort((a, b) => recordTime(b) - recordTime(a));
  return (
    <List navigationTitle={person.name} searchBarPlaceholder={`Search meetings with ${person.name}...`}>
      {notes.map((record) => (
        <NoteListItem key={record.id} doc={toDoc(record)} />
      ))}
    </List>
  );
}

function briefPrompt(meeting: Meeting, related: RelatedNote[]) {
  const people = meeting.attendees.map((person) => person.name).join(", ") || "no one else";
  return [
    `I'm about to have a meeting called "${meeting.title}" on ${new Date(meeting.start).toLocaleString()} with ${people}.`,
    related.length
      ? "Using the notes from our earlier meetings, write a short prep brief in Markdown with these sections:"
      : "There are no earlier notes with these people. Write a short prep brief in Markdown with these sections:",
    "## Last Time: what we discussed and decided.",
    "## Open Items: commitments, action items and questions still open, with owners where the notes say.",
    "## To Raise: what I should follow up on or ask in this meeting.",
    "Keep each section to a few bullets. Say so when the notes don't cover something rather than guessing.",
  ].join("\n");
}

/** Asks Granola's chat to brief you from earlier notes. Runs only when you open it: it uses Granola AI. */
function PrepBrief({ meeting, related }: { meeting: Meeting; related: RelatedNote[] }) {
  const notes = related.slice(0, BRIEF_NOTES);
  // The brief so far, shown as Granola streams it in.
  const [streamed, setStreamed] = useState("");
  const abortable = useRef<AbortController | null>(null);
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      let text = "";
      setStreamed("");
      const full = await chatWithDocuments(
        {
          chat_history: [{ role: "USER", text: briefPrompt(meeting, notes), file_attachments: [] }],
          document_ids: notes.map((note) => note.record.id),
          // With no earlier notes, leave the count to Granola rather than asking for zero.
          num_meetings_in_context: notes.length || undefined,
          user_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
        (chunk) => {
          text += chunk;
          setStreamed(text);
        },
        abortable.current?.signal,
      );
      return full || text;
    },
    [],
    { abortable, failureToastOptions: { title: "Couldn't write the brief" } },
  );
  // While it streams, and after a failure, show what's arrived. usePromise aborts it on leaving.
  const markdown = data || streamed;
  const placeholder = isLoading
    ? "_Writing your brief…_"
    : error
      ? "Couldn't write the brief. Try again in a moment."
      : "_Granola didn't return a brief. Try again in a moment._";

  const sources = notes.length
    ? `\n\n---\n\nFrom ${notes.length} earlier ${notes.length === 1 ? "note" : "notes"}: ${notes
        .map((note) => `${note.record.title} (${new Date(recordTime(note.record)).toLocaleDateString()})`)
        .join(", ")}`
    : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Prep Brief"
      markdown={`# ${meeting.title}\n\n${markdown || placeholder}${isLoading ? "" : sources}`}
      actions={
        <ActionPanel>
          {markdown ? <Action.CopyToClipboard title="Copy Brief" content={markdown} /> : null}
          {!isLoading && (error || !markdown) ? (
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
          ) : null}
          {meeting.callUrl ? <Action.OpenInBrowser title="Join Call" icon={Icon.Video} url={meeting.callUrl} /> : null}
        </ActionPanel>
      }
    />
  );
}

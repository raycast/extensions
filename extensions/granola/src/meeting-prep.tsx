import { Action, ActionPanel, Color, Detail, Icon, LaunchProps, List } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { ReactNode, useEffect, useMemo, useState } from "react";
import { NoteListItem } from "./components/NoteComponents";
import Unresponsive from "./templates/unresponsive";
import {
  attendeeSummary,
  formatAgo,
  formatTime,
  formatWhen,
  linkedInUrl,
  openNote,
  personIcon,
  startNote,
} from "./utils/format";
import { chatWithDocuments } from "./utils/granolaApi";
import { COMMAND_NOTES, loadCalendarEvents, loadMeetingRecords, loadSelfEmail } from "./utils/meetingData";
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
  const [events, records, selfEmail] = await Promise.all([
    loadCalendarEvents(),
    loadMeetingRecords(COMMAND_NOTES),
    loadSelfEmail(),
  ]);
  const meetings = prepMeetings(events, { selfEmail, now: Date.now(), days: 7, eventId });
  return { meetings, records, selfEmail };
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
  const { data, isLoading, error, revalidate } = usePromise(loadPrepData, [props.launchContext?.eventId], {
    onError: (loadError) => {
      void showFailureToast(loadError, { title: "Couldn't load your meetings" });
    },
  });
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

  if (error && !data) return <Unresponsive context="meeting-prep" error={error} />;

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
          shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
        />
      ) : null}
      {meeting.htmlLink ? (
        <Action.OpenInBrowser title="Open in Google Calendar" icon={Icon.Calendar} url={meeting.htmlLink} />
      ) : null}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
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
      {isLoading ? null : (
        // Only once loaded, so "No Upcoming Meetings" doesn't flash before the meetings arrive.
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
  meetingActions,
}: {
  person: Attendee;
  records: MeetingRecord[];
  meetingActions: ReactNode;
}) {
  const last = person.lastMeeting;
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
          : [{ tag: { value: "First meeting", color: Color.Green } }]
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
              <Action.OpenInBrowser title="Open Linkedin" icon={Icon.Link} url={linkedInUrl(person.linkedin)} />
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
  const [markdown, setMarkdown] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const notes = related.slice(0, BRIEF_NOTES);

  useEffect(() => {
    const controller = new AbortController();
    let text = "";
    chatWithDocuments(
      {
        chat_history: [{ role: "USER", text: briefPrompt(meeting, notes), file_attachments: [] }],
        document_ids: notes.map((note) => note.record.id),
        // With no earlier notes, leave the count to Granola rather than asking for zero.
        num_meetings_in_context: notes.length || undefined,
        user_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      (chunk) => {
        text += chunk;
        setMarkdown(text);
      },
      controller.signal,
    )
      .then((full) => setMarkdown(full || text))
      .catch(async (briefError) => {
        if (controller.signal.aborted) return;
        await showFailureToast(briefError, { title: "Couldn't write the brief" });
        setMarkdown(text || "Couldn't write the brief. Try again in a moment.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, []);

  const sources = notes.length
    ? `\n\n---\n\nFrom ${notes.length} earlier ${notes.length === 1 ? "note" : "notes"}: ${notes
        .map((note) => `${note.record.title} (${new Date(recordTime(note.record)).toLocaleDateString()})`)
        .join(", ")}`
    : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Prep Brief"
      markdown={`# ${meeting.title}\n\n${markdown || "_Writing your brief…_"}${isLoading ? "" : sources}`}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Brief" content={markdown} />
          {meeting.callUrl ? <Action.OpenInBrowser title="Join Call" icon={Icon.Video} url={meeting.callUrl} /> : null}
        </ActionPanel>
      }
    />
  );
}

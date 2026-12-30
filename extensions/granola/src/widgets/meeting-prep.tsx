import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { emailDomain, focusMeeting, STARTING_SOON, withoutTeammates } from "../utils/meetings";
import {
  formatAgo,
  formatTime,
  formatWhen,
  linkedInUrl,
  noHistoryLabel,
  openNote,
  personIcon,
  startNote,
} from "../utils/format";
import {
  emptyState,
  maintenanceActions,
  openCommand,
  recoveryAction,
  staleTooltip,
  useBoundaryClock,
  useWidgetData,
} from "../utils/widget";
import { loadPrepMeetings, PrepAttendee } from "../utils/widgetData";

const MAX_ITEMS = 12; // the most a widget template shows

/** People you've met before first, most recent first, then people with no earlier notes. */
function byHistory(people: PrepAttendee[]) {
  // Sorting is stable, so people without history keep the calendar's order.
  return [...people].sort((a, b) => (b.lastMeeting?.date ?? 0) - (a.lastMeeting?.date ?? 0));
}

export default function MeetingPrep() {
  const { hideTeammates } = getPreferenceValues<Preferences.Widgets.MeetingPrep>();
  const { data, isLoading, error, signedOut, revalidate } = useWidgetData(loadPrepMeetings, []);
  const meetings = data?.meetings ?? [];
  // Move on to the next meeting when this one ends.
  // Re-render when the card should change: the next meeting takes over, starts, or ends.
  const now = useBoundaryClock(meetings.flatMap((m) => [m.start - STARTING_SOON, m.start, m.end]));
  const meeting = focusMeeting(meetings, now);
  const state = { signedOut, error, hasContent: !!meeting, revalidate };

  const shown = meeting ? withoutTeammates(meeting.attendees, data?.teammateDomain, hideTeammates) : [];
  const hiddenTeammates = meeting ? meeting.attendees.length - shown.length : 0;
  // One tile goes to the meeting itself.
  const people = byHistory(shown).slice(0, MAX_ITEMS - 1);
  const noHistory = noHistoryLabel(data?.historySince);

  const prep = meeting ? (
    <Action
      title="Prepare for Meeting"
      icon={Icon.PersonLines}
      onAction={() => openCommand("meeting-prep", { eventId: meeting.id })}
    />
  ) : (
    <Action title="Open Meeting Prep" icon={Icon.PersonLines} onAction={() => openCommand("meeting-prep")} />
  );
  const join = meeting?.callUrl ? (
    <Action.OpenInBrowser title="Join Call" icon={Icon.Video} url={meeting.callUrl} />
  ) : null;
  const note = meeting?.noteId ? (
    <Action title="Open Note in Granola" icon={Icon.Document} onAction={() => openNote(meeting.noteId!)} />
  ) : (
    <Action title="Start Note in Granola" icon={Icon.Plus} onAction={startNote} />
  );

  // List items have no faded state, so a clock marks a card that couldn't refresh.
  const stale: Widget.Accessory[] = error && meeting ? [{ icon: Icon.Clock, tooltip: staleTooltip(error) }] : [];

  return (
    <Widget.List
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {recoveryAction(state)}
          {prep}
          {join}
          {note}
          {maintenanceActions(state)}
        </ActionPanel>
      }
    >
      {emptyState(state, "next meeting", {
        title: "No upcoming meetings",
        subtitle: "Meetings with others in the next 7 days show up here",
      })}
      {meeting ? (
        // The meeting comes first, so the card says which meeting these people are for.
        <Widget.List.Item
          key={`meeting-${meeting.id}`}
          id={`meeting-${meeting.id}`}
          icon={meeting.start <= now ? { source: Icon.Dot, tintColor: Color.Green } : Icon.Calendar}
          title={meeting.title}
          subtitle={meeting.start <= now ? `Now · until ${formatTime(meeting.end)}` : formatWhen(meeting.start, now)}
          accessories={[
            {
              icon: Icon.TwoPeople,
              text: String(meeting.attendees.length),
              tooltip:
                hiddenTeammates > 0
                  ? `${meeting.attendees.length} invited, ${hiddenTeammates} ${hiddenTeammates === 1 ? "teammate" : "teammates"} hidden`
                  : `${meeting.attendees.length} invited`,
            },
            ...stale,
          ]}
          actions={
            <ActionPanel>
              {prep}
              {join}
              {note}
            </ActionPanel>
          }
        />
      ) : null}
      {meeting
        ? people.map((person) => (
            <Widget.List.Item
              key={person.email}
              id={person.email}
              icon={{ value: personIcon(person), tooltip: person.email }}
              title={person.name}
              subtitle={[person.jobTitle, person.company].filter(Boolean).join(" · ") || emailDomain(person.email)}
              accessories={
                person.lastMeeting
                  ? [
                      {
                        icon: Icon.Calendar,
                        text: String(person.meetingCount),
                        tooltip: `${person.meetingCount} ${person.meetingCount === 1 ? "meeting" : "meetings"} together`,
                      },
                      {
                        text: formatAgo(person.lastMeeting.date, now),
                        tooltip: `Last met: ${person.lastMeeting.title}`,
                      },
                    ]
                  : [
                      {
                        text: noHistory.isFirst ? { value: noHistory.text, color: Color.Green } : noHistory.text,
                        tooltip: noHistory.tooltip,
                      },
                    ]
              }
              actions={
                <ActionPanel>
                  {person.lastMeeting ? (
                    <Action
                      title="Open Last Meeting"
                      icon={Icon.Document}
                      onAction={() => openNote(person.lastMeeting!.id)}
                    />
                  ) : null}
                  {prep}
                  <Action.CopyToClipboard title="Copy Email" content={person.email} />
                  <Action.OpenInBrowser title="Send Email" icon={Icon.Envelope} url={`mailto:${person.email}`} />
                  {person.linkedin ? (
                    // eslint-disable-next-line @raycast/prefer-title-case -- LinkedIn is the official spelling
                    <Action.OpenInBrowser title="Open LinkedIn" icon={Icon.Link} url={linkedInUrl(person.linkedin)} />
                  ) : null}
                </ActionPanel>
              }
            />
          ))
        : null}
    </Widget.List>
  );
}

import { Action, ActionPanel, Color, getPreferenceValues, Icon, Widget } from "@raycast/api";
import { useEffect } from "react";
import { focusMeeting } from "../utils/meetings";
import { attendeeSummary, formatTime, formatWhen, openNote, startNote } from "../utils/format";
import {
  emptyState,
  maintenanceActions,
  openCommand,
  recoveryAction,
  useBoundaryClock,
  useWidgetData,
} from "../utils/widget";
import { loadNextMeetings } from "../utils/widgetData";

const MINUTE = 60_000;
/** The countdown bar fills over the last hour before a meeting. */
const BAR_WINDOW = 60 * MINUTE;
const SOON = 5 * MINUTE;
/** From this close to the start, Enter joins the call instead of opening Meeting Prep. */
const JOIN_WINDOW = 10 * MINUTE;

export default function NextMeeting() {
  const { includeSolo } = getPreferenceValues<Preferences.Widgets.NextMeeting>();
  const { data, isLoading, error, signedOut, revalidate } = useWidgetData(loadNextMeetings, [includeSolo]);
  const meetings = data?.meetings ?? [];
  // Re-render when the card should change: the bar appears, Enter starts joining the call, the start
  // nears, it starts, it ends.
  const now = useBoundaryClock(
    meetings.flatMap((m) => [m.start - BAR_WINDOW, m.start - JOIN_WINDOW, m.start - SOON, m.start, m.end]),
  );

  // While the card is on screen, look at the calendar again every 15 minutes.
  useEffect(() => {
    const timer = setInterval(revalidate, 15 * MINUTE);
    return () => clearInterval(timer);
  }, [revalidate]);

  const meeting = focusMeeting(meetings, now);
  const state = { signedOut, error, hasContent: !!meeting, revalidate };

  if (!meeting) {
    return (
      <Widget.Timer
        isLoading={isLoading}
        title="Next Meeting"
        actions={
          <ActionPanel>
            {recoveryAction(state)}
            <Action title="Start Note in Granola" icon={Icon.Plus} onAction={startNote} />
            {maintenanceActions(state)}
          </ActionPanel>
        }
      >
        {emptyState(state, "meetings", {
          title: "No upcoming meetings",
          subtitle: includeSolo
            ? "Nothing on your calendar in the next 7 days"
            : "No meetings with others in the next 7 days",
        })}
      </Widget.Timer>
    );
  }

  const inProgress = meeting.start <= now;
  const untilStart = meeting.start - now;
  const people = attendeeSummary(meeting.attendees);
  // A timer has no stale mark, so the subtitle says when the meeting may have moved since.
  const subtitle = [
    error ? "Not refreshed" : undefined,
    inProgress ? `Until ${formatTime(meeting.end)}` : formatWhen(meeting.start, now),
    people,
  ]
    .filter(Boolean)
    .join(" · ");

  const join = meeting.callUrl ? (
    <Action.OpenInBrowser title="Join Call" icon={Icon.Video} url={meeting.callUrl} />
  ) : null;
  const note = meeting.noteId ? (
    <Action title="Open Note in Granola" icon={Icon.Document} onAction={() => openNote(meeting.noteId!)} />
  ) : (
    <Action title="Start Note in Granola" icon={Icon.Plus} onAction={startNote} />
  );
  const prep = (
    <Action
      title="Prepare for Meeting"
      icon={Icon.PersonLines}
      onAction={() => openCommand("meeting-prep", { eventId: meeting.id })}
    />
  );
  // Around meeting time, Enter gets you into it: the call, or the note for an in-person meeting.
  const atMeetingTime = inProgress || untilStart <= JOIN_WINDOW;
  const primary = atMeetingTime ? (join ?? note) : prep;

  return (
    <Widget.Timer
      isLoading={isLoading}
      title={meeting.title}
      subtitle={subtitle}
      {...(inProgress
        ? { endsAt: meeting.end, duration: meeting.end - meeting.start, color: Color.Green }
        : {
            endsAt: meeting.start,
            duration: untilStart <= BAR_WINDOW ? BAR_WINDOW : undefined,
            color: untilStart <= SOON ? Color.Orange : undefined,
          })}
      actions={
        <ActionPanel>
          {recoveryAction(state)}
          {primary}
          {primary === prep ? join : prep}
          {primary === note ? null : note}
          {meeting.attendees.length > 0 ? (
            <Action.CopyToClipboard
              title="Copy Attendee Emails"
              content={meeting.attendees.map((person) => person.email).join(", ")}
            />
          ) : null}
          {meeting.htmlLink ? (
            <Action.OpenInBrowser title="Open in Google Calendar" icon={Icon.Calendar} url={meeting.htmlLink} />
          ) : null}
          {maintenanceActions(state)}
        </ActionPanel>
      }
    >
      {emptyState(state, "meetings", { title: "No upcoming meetings" })}
    </Widget.Timer>
  );
}

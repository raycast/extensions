import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { fetchUpcomingMeetings, isCalendarNotConnectedError } from "@/entities/calendar-event/api";
import type { UpcomingMeeting } from "@/entities/calendar-event/types";
import { addFredToLiveMeeting } from "@/entities/meeting/api";
import { getFirefliesConfig } from "@/shared/config/env";
import { formatRelativeDay, formatTimeRange } from "@/shared/lib/format";
import { buildMeetingPrepWebUrl, openMeetingPrep } from "@/shared/lib/links";

export function UpcomingMeetingsView() {
  const { webAppUrl } = getFirefliesConfig();
  const {
    data: meetings,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(async () => fetchUpcomingMeetings(30), [], {
    keepPreviousData: true,
    onError: (err) => {
      if (!isCalendarNotConnectedError(err)) {
        void showFailureToast(err, { title: "Failed to load upcoming meetings" });
      }
    },
  });

  const calendarDisconnected = isCalendarNotConnectedError(error);

  const sections = new Map<string, UpcomingMeeting[]>();
  for (const meeting of meetings ?? []) {
    const dayLabel = meeting.start_time ? formatRelativeDay(meeting.start_time) : "Upcoming";
    const group = sections.get(dayLabel) ?? [];
    group.push(meeting);
    sections.set(dayLabel, group);
  }

  async function handleSendFred(meeting: UpcomingMeeting) {
    if (!meeting.meeting_link) {
      await showToast({ style: Toast.Style.Failure, title: "No meeting link found on this calendar event" });
      return;
    }
    const toast = await showToast({ style: Toast.Style.Animated, title: "Sending Fred to meeting..." });
    try {
      const result = await addFredToLiveMeeting({
        meetingLink: meeting.meeting_link,
        title: meeting.title ?? undefined,
      });
      if (result.success) {
        toast.style = Toast.Style.Success;
        toast.title = "Fred is joining the meeting";
        void revalidate();
      } else {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not add Fred to this meeting";
      }
    } catch (err) {
      await showFailureToast(err, { title: "Failed to send Fred" });
    }
  }

  function renderMeetingItem(meeting: UpcomingMeeting) {
    const webPrepUrl = buildMeetingPrepWebUrl(meeting.id);
    const timeLabel = meeting.start_time ? formatTimeRange(meeting.start_time, meeting.end_time) : "Time TBD";
    const attendeeCount = meeting.attendees?.length ?? 0;

    const accessories: List.Item.Accessory[] = [];
    if (attendeeCount > 0) {
      accessories.push({ icon: Icon.TwoPeople, text: String(attendeeCount) });
    }
    accessories.push({ text: timeLabel });

    return (
      <List.Item
        key={meeting.id}
        id={meeting.id}
        icon={Icon.Calendar}
        title={meeting.title || "Untitled Meeting"}
        subtitle={meeting.organizer_email ?? undefined}
        accessories={accessories}
        actions={
          <ActionPanel>
            <ActionPanel.Section>
              <Action title="Open Meeting Prep" icon={Icon.Stars} onAction={() => void openMeetingPrep(meeting.id)} />
              <Action.OpenInBrowser
                title="Open Meeting Prep in Browser"
                url={webPrepUrl}
                shortcut={Keyboard.Shortcut.Common.OpenWith}
              />
              {meeting.meeting_link ? (
                <Action.OpenInBrowser
                  title="Join Video Call"
                  icon={Icon.Video}
                  url={meeting.meeting_link}
                  shortcut={{ modifiers: ["cmd"], key: "j" }}
                />
              ) : null}
              {meeting.meeting_link ? (
                <Action
                  title="Send Fred to Meeting"
                  icon={Icon.AddPerson}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                  onAction={() => void handleSendFred(meeting)}
                />
              ) : null}
            </ActionPanel.Section>
            <ActionPanel.Section>
              <Action.CopyToClipboard
                title="Copy Meeting Prep Link"
                content={webPrepUrl}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => void revalidate()}
              />
            </ActionPanel.Section>
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter upcoming meetings...">
      {!isLoading ? (
        calendarDisconnected ? (
          <List.EmptyView
            icon={Icon.Plug}
            title="No calendar connected"
            description="Connect your Google or Outlook calendar in Fireflies to see upcoming meetings and open Meeting Prep."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Connect Calendar in Fireflies" url={`${webAppUrl}/settings`} />
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        ) : error && (meetings ?? []).length === 0 ? (
          <List.EmptyView
            icon={Icon.ExclamationMark}
            title="Failed to load upcoming meetings"
            description={error.message || "An unexpected error occurred while fetching upcoming meetings."}
            actions={
              <ActionPanel>
                <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        ) : (
          <List.EmptyView
            icon={Icon.Calendar}
            title="No upcoming meetings"
            description="Your upcoming calendar meetings will appear here."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Fireflies Dashboard" url={webAppUrl} />
                <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={() => void revalidate()} />
              </ActionPanel>
            }
          />
        )
      ) : null}

      {Array.from(sections.entries()).map(([dayLabel, items]) => (
        <List.Section key={dayLabel} title={dayLabel} subtitle={String(items.length)}>
          {items.map(renderMeetingItem)}
        </List.Section>
      ))}
    </List>
  );
}

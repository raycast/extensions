import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Icon,
  Keyboard,
  Toast,
  confirmAlert,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { getCalendarClient } from "../lib/google";
import { canChangeResponseStatus } from "../lib/utils";
import { showFailureToast } from "@raycast/utils";
import { calendar_v3 } from "@googleapis/calendar";
import ResponseNoteForm from "./ResponseNoteForm";
import {
  RESPONSE_STATUSES,
  ResponseStatus,
  buildOneTapResponsePatch,
  formatOneTapToast,
  hasResponseNote,
  noteActionTitle,
  responseTitle,
} from "../lib/response";

const preferences = getPreferenceValues();
const changeResponseShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "r" },
  Windows: { modifiers: ["ctrl", "shift"], key: "r" },
};
const respondWithNoteShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "opt"], key: "n" },
  Windows: { modifiers: ["ctrl", "alt"], key: "n" },
};

const responseIcons: Record<ResponseStatus, Icon> = {
  accepted: Icon.CheckCircle,
  tentative: Icon.CircleDisabled,
  declined: Icon.XMarkCircle,
};

const EventActions = ({
  event,
  revalidate,
  calendar,
}: {
  event: calendar_v3.Schema$Event;
  calendar: calendar_v3.Schema$CalendarListEntry | null;
  revalidate: () => void;
}) => {
  const meetingAction = {
    title: "Open Meeting",
    url: event.conferenceData?.entryPoints?.[0]?.uri,
    shortcut: {
      macOS: { modifiers: ["cmd"], key: "m" },
      Windows: { modifiers: ["ctrl"], key: "m" },
    } as Keyboard.Shortcut,
  };
  const eventAction = {
    title: "Open in Google Calendar",
    url: event.htmlLink,
    shortcut: Keyboard.Shortcut.Common.Open,
  };
  const openCommandJoinsMeeting = preferences.openCommandJoinsMeeting && meetingAction.url;
  const primaryAction = openCommandJoinsMeeting ? meetingAction : eventAction;
  const secondaryAction = openCommandJoinsMeeting ? eventAction : meetingAction;

  const selfAttendee = event.attendees?.find((attendee) => attendee.self);
  const showChangeResponseStatus = canChangeResponseStatus(event);
  return (
    <ActionPanel>
      <ActionPanel.Section>
        {primaryAction.url && <Action.OpenInBrowser title={primaryAction.title} url={primaryAction.url} />}
        {secondaryAction.url && <Action.OpenInBrowser title={secondaryAction.title} url={secondaryAction.url} />}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {showChangeResponseStatus && (
          <ActionPanel.Submenu icon={Icon.CheckCircle} title="Change Response Status" shortcut={changeResponseShortcut}>
            {RESPONSE_STATUSES.map((status) => {
              const currentStatus = selfAttendee?.responseStatus;
              const isCurrentStatus = status === currentStatus;

              return (
                <Action
                  key={status}
                  title={responseTitle(status)}
                  icon={{
                    source: responseIcons[status],
                    tintColor: isCurrentStatus ? Color.Green : Color.PrimaryText,
                  }}
                  onAction={async () => {
                    if (!event.id || !selfAttendee?.email) {
                      await showFailureToast(new Error("You are not an attendee of this event."), {
                        title: "Failed changing response status",
                      });
                      return;
                    }

                    const calendarClient = getCalendarClient();
                    try {
                      await showToast({ style: Toast.Style.Animated, title: "Changing response status" });
                      await calendarClient.events.patch({
                        calendarId: calendar?.id ?? "primary",
                        eventId: event.id,
                        ...buildOneTapResponsePatch(selfAttendee.email, status),
                      });
                      await showToast({
                        style: Toast.Style.Success,
                        title: formatOneTapToast(status),
                      });
                      revalidate();
                    } catch (error) {
                      await showFailureToast(error, { title: "Failed changing response status" });
                    }
                  }}
                />
              );
            })}
            <Action.Push
              icon={Icon.Pencil}
              title={noteActionTitle(hasResponseNote(selfAttendee))}
              shortcut={respondWithNoteShortcut}
              target={<ResponseNoteForm event={event} calendar={calendar} revalidate={revalidate} />}
            />
          </ActionPanel.Submenu>
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {event.htmlLink && (
          <Action.CopyToClipboard
            title="Copy Event Link"
            content={event.htmlLink}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
        )}
        {event.summary && (
          <Action.CopyToClipboard
            title="Copy Event Title"
            content={event.summary}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
        )}
        {event.conferenceData?.entryPoints?.[0]?.uri && (
          <Action.CopyToClipboard
            title="Copy Meeting Link"
            content={event.conferenceData.entryPoints[0].uri}
            shortcut={Keyboard.Shortcut.Common.CopyPath}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        {event.id && (
          <Action
            title="Delete Event"
            icon={Icon.Trash}
            shortcut={Keyboard.Shortcut.Common.Remove}
            style={Action.Style.Destructive}
            onAction={async () => {
              const isConfirmed = await confirmAlert({
                title: "Delete Event",
                message: "Are you sure you want to delete this event?",
                icon: Icon.Trash,
                primaryAction: {
                  title: "Delete Event",
                  style: Alert.ActionStyle.Destructive,
                },
              });
              if (!isConfirmed) {
                return;
              }

              const calendarClient = getCalendarClient();

              try {
                await showToast({ style: Toast.Style.Animated, title: "Deleting event" });
                await calendarClient.events.delete({
                  calendarId: calendar?.id ?? "primary",
                  eventId: event.id ?? undefined,
                });

                await showToast({ style: Toast.Style.Success, title: "Deleted event" });

                revalidate();
              } catch (error) {
                await showFailureToast(error, { title: "Failed to delete event" });
              }
            }}
          />
        )}
      </ActionPanel.Section>
      <ActionPanel.Section>
        <Action
          title="Refresh"
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={revalidate}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
};

export default EventActions;

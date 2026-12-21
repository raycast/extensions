import { Action, ActionPanel, Form, Toast, getPreferenceValues, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { calendar_v3 } from "@googleapis/calendar";
import { getCalendarClient } from "../lib/google";
import { getNotificationLevel } from "../lib/events";
import {
  RESPONSE_STATUSES,
  buildNoteResponsePatch,
  formatNoteResponseToast,
  isResponseStatus,
  normalizeResponseNote,
  resolveFormResponseStatus,
  responseTitle,
} from "../lib/response";

type FormValues = {
  response: string;
  note: string;
};

export default function ResponseNoteForm({
  event,
  calendar,
  revalidate,
}: {
  event: calendar_v3.Schema$Event;
  calendar: calendar_v3.Schema$CalendarListEntry | null;
  revalidate: () => void;
}) {
  const { pop } = useNavigation();
  const preferences = getPreferenceValues<Preferences>();
  const selfAttendee = event.attendees?.find((attendee) => attendee.self);

  const { itemProps, handleSubmit } = useForm<FormValues>({
    initialValues: {
      response: resolveFormResponseStatus(selfAttendee?.responseStatus),
      note: normalizeResponseNote(selfAttendee?.comment),
    },
    onSubmit: async (values) => {
      if (!event.id) {
        await showFailureToast(new Error("This event cannot be updated."), { title: "Failed to respond" });
        return;
      }
      if (!selfAttendee?.email) {
        await showFailureToast(new Error("You are not an attendee of this event."), { title: "Failed to respond" });
        return;
      }

      if (!isResponseStatus(values.response)) {
        await showFailureToast(new Error("Choose Yes, Maybe, or No."), { title: "Failed to respond" });
        return;
      }

      const calendarClient = getCalendarClient();
      const note = normalizeResponseNote(values.note);
      const patch = buildNoteResponsePatch(
        selfAttendee.email,
        values.response,
        note,
        getNotificationLevel({}, preferences.sendInvitations),
      );

      try {
        await showToast({ style: Toast.Style.Animated, title: "Responding" });
        await calendarClient.events.patch({
          calendarId: calendar?.id ?? "primary",
          eventId: event.id,
          ...patch,
        });
        await showToast({
          style: Toast.Style.Success,
          title: formatNoteResponseToast(values.response, note),
        });
        revalidate();
        pop();
      } catch (error) {
        await showFailureToast(error, { title: "Failed to respond" });
      }
    },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send Response" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown title="Response" {...itemProps.response}>
        {RESPONSE_STATUSES.map((status) => (
          <Form.Dropdown.Item key={status} value={status} title={responseTitle(status)} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        title="Note"
        placeholder="Visible to the organizer and other guests"
        info="Leave empty to remove an existing note."
        {...itemProps.note}
      />
    </Form>
  );
}

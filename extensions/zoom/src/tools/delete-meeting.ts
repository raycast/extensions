import { withAccessToken } from "@raycast/utils";
import { deleteMeeting, getMeeting } from "../api/meetings";
import { zoom } from "../components/withZoomAuth";
import { format, formatDuration, intervalToDuration } from "date-fns";

type Input = {
  /** The ID of the meeting to delete */
  meetingId: string;
  /** The start time of the session to delete, exactly as returned by get-upcoming-meetings. Always set it to delete a single session of a recurring meeting (type 8): all its sessions share the same ID, and without a start time the whole series is deleted. Leave it out for any other meeting: nothing is deleted if the meeting has no separate sessions. */
  start_time?: string;
};

export default withAccessToken(zoom)(async ({ meetingId, start_time }: Input) => {
  return await deleteMeeting(meetingId, start_time);
});

export const confirmation = withAccessToken(zoom)(async ({ meetingId, start_time }: Input) => {
  const meeting = await getMeeting(meetingId);
  const isRecurring = meeting.type === 8;

  const info = [
    { name: "Meeting ID", value: meeting.id },
    { name: "Meeting URL", value: meeting.join_url },
    { name: "Duration", value: formatDuration(intervalToDuration({ start: 0, end: meeting.duration * 60 * 1000 })) },
  ];

  /* Instant and recurring meetings without fixed time don't have a start time */
  if (meeting.type !== 3 && meeting.type !== 1) {
    const startTime = isRecurring && start_time ? start_time : meeting.start_time;
    info.push({ name: "Start time", value: format(new Date(startTime), "EEE MMM d HH:mm") });
  }

  if (meeting.agenda) info.push({ name: "Agenda", value: meeting.agenda });
  if (meeting.topic) info.push({ name: "Topic", value: meeting.topic });
  if (meeting.timezone) info.push({ name: "Timezone", value: meeting.timezone });

  let message = "Are you sure you want to delete the selected meeting?";
  if (isRecurring) {
    message = start_time
      ? "Are you sure you want to delete the selected session of this recurring meeting?"
      : "Are you sure you want to delete all sessions of this recurring meeting?";
  }

  return {
    message,
    info,
  };
});

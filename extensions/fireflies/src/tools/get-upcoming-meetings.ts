import { fetchUpcomingMeetings } from "@/entities/calendar-event/api";
import { withFirefliesAuth } from "@/shared/auth/oauth";
import { buildMeetingPrepWebUrl } from "@/shared/lib/links";

type Input = {
  /** Maximum number of upcoming meetings to return (default 10). */
  limit?: number;
};

async function getUpcomingMeetingsTool(input: Input) {
  const limit = input.limit ? Math.min(Math.max(input.limit, 1), 25) : 10;
  const meetings = await fetchUpcomingMeetings(limit);

  return meetings.map((meeting) => ({
    id: meeting.id,
    title: meeting.title ?? "Untitled Meeting",
    startTime: meeting.start_time ?? null,
    endTime: meeting.end_time ?? null,
    organizerEmail: meeting.organizer_email ?? null,
    meetingLink: meeting.meeting_link ?? null,
    meetingPrepUrl: buildMeetingPrepWebUrl(meeting.id),
  }));
}

export default withFirefliesAuth(getUpcomingMeetingsTool);

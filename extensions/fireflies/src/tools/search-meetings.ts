import { fetchMeetings } from "@/entities/meeting/api";
import { withFirefliesAuth } from "@/shared/auth/oauth";
import { buildMeetingWebUrl } from "@/shared/lib/links";

type Input = {
  /** Optional keyword to search across meeting titles and transcripts. */
  keyword?: string;
  /** Optional list of participant email addresses to filter by. */
  participants?: string[];
  /** Optional ISO-8601 start date/time filter (e.g. "2026-12-01T00:00:00Z"). */
  fromDate?: string;
  /** Optional ISO-8601 end date/time filter (e.g. "2026-12-10T23:59:59Z"). */
  toDate?: string;
  /** Only return meetings owned by the signed-in user. */
  mine?: boolean;
  /** Maximum number of meetings to return (1-25). */
  limit?: number;
};

async function searchMeetingsTool(input: Input) {
  const limit = input.limit ? Math.min(Math.max(input.limit, 1), 25) : 10;
  const meetings = await fetchMeetings({
    keyword: input.keyword,
    participants: input.participants,
    fromDate: input.fromDate,
    toDate: input.toDate,
    mine: input.mine,
    limit,
  });

  return meetings.map((meeting) => ({
    id: meeting.id,
    title: meeting.title,
    date: meeting.dateString ?? null,
    durationMinutes: meeting.duration ?? null,
    organizerEmail: meeting.organizer_email ?? null,
    shortSummary: meeting.summary?.short_summary ?? null,
    url: buildMeetingWebUrl(meeting.id),
  }));
}

export default withFirefliesAuth(searchMeetingsTool);

import { fetchMeetings } from "@/entities/meeting/api";
import { withFirefliesAuth } from "@/shared/auth/oauth";
import { buildMeetingWebUrl } from "@/shared/lib/links";

type Input = {
  /** Optional keyword to search across meeting titles and transcripts. */
  keyword?: string;
  /** Only return meetings owned by the signed-in user. */
  mine?: boolean;
  /** Maximum number of meetings to return (1-25). */
  limit?: number;
};

async function searchMeetingsTool(input: Input) {
  const limit = input.limit ? Math.min(Math.max(input.limit, 1), 25) : 10;
  const meetings = await fetchMeetings({
    keyword: input.keyword,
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

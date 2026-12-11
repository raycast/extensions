import { fetchMeetingSummary } from "@/entities/meeting/api";
import { withFirefliesAuth } from "@/shared/auth/oauth";
import { buildMeetingWebUrl } from "@/shared/lib/links";

type Input = {
  /** The Fireflies meeting/transcript ID. */
  meetingId: string;
};

async function getMeetingSummaryTool(input: Input) {
  const detail = await fetchMeetingSummary(input.meetingId);
  if (!detail) {
    return { found: false, meetingId: input.meetingId };
  }

  return {
    found: true,
    id: detail.id,
    title: detail.title,
    date: detail.dateString ?? null,
    organizerEmail: detail.organizer_email ?? null,
    overview: detail.summary?.overview ?? detail.summary?.short_summary ?? null,
    actionItems: detail.summary?.action_items ?? null,
    keywords: detail.summary?.keywords ?? [],
    url: buildMeetingWebUrl(detail.id),
  };
}

export default withFirefliesAuth(getMeetingSummaryTool);

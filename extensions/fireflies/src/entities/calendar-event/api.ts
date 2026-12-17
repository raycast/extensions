import { FirefliesApiError, graphqlRequest, type GraphQLRequestOptions } from "@/shared/api/graphql-client";
import type { UpcomingMeeting } from "./types";

const GET_UPCOMING_MEETINGS_QUERY = `
  query GetUpcomingMeetings {
    upcoming_meetings {
      id
      ical_uid
      calendar_type
      title
      start_time
      end_time
      meeting_link
      organizer_email
      attendees {
        email
        response_status
        organizer
        optional
      }
    }
  }
`;

export function isCalendarNotConnectedError(error: unknown): boolean {
  if (!(error instanceof FirefliesApiError)) {
    return false;
  }
  return error.code === "CALENDAR_NOT_CONNECTED" || error.message.toLowerCase().includes("calendar not connected");
}

export async function fetchUpcomingMeetings(
  limit?: number,
  options?: GraphQLRequestOptions,
): Promise<UpcomingMeeting[]> {
  const data = await graphqlRequest<{ upcoming_meetings: UpcomingMeeting[] | null }>(
    GET_UPCOMING_MEETINGS_QUERY,
    undefined,
    options,
  );
  const meetings = data.upcoming_meetings ?? [];
  return limit !== undefined && limit > 0 ? meetings.slice(0, limit) : meetings;
}

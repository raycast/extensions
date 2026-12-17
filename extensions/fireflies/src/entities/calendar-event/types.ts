export type UpcomingMeetingResponseStatus = "accepted" | "declined" | "tentative" | "needs_action";

export interface UpcomingMeetingAttendee {
  email?: string | null;
  response_status: UpcomingMeetingResponseStatus;
  organizer: boolean;
  optional: boolean;
}

export interface UpcomingMeeting {
  id: string;
  ical_uid?: string | null;
  calendar_type?: string | null;
  title?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  meeting_link?: string | null;
  organizer_email?: string | null;
  attendees?: UpcomingMeetingAttendee[] | null;
}

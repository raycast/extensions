export interface MeetingAttendee {
  displayName?: string | null;
  email?: string | null;
}

export interface MeetingSummary {
  short_summary?: string | null;
  short_overview?: string | null;
  overview?: string | null;
  gist?: string | null;
  bullet_gist?: string | null;
  shorthand_bullet?: string | null;
  outline?: string | null;
  notes?: string | null;
  keywords?: string[] | null;
  action_items?: string | null;
  topics_discussed?: string[] | null;
  meeting_type?: string | null;
}

export interface MeetingListItem {
  id: string;
  title: string;
  dateString?: string | null;
  duration?: number | null;
  organizer_email?: string | null;
  meeting_link?: string | null;
  summary?: Pick<MeetingSummary, "short_summary" | "keywords" | "action_items"> | null;
  meeting_attendees?: MeetingAttendee[] | null;
  participants?: string[] | null;
}

export interface MeetingSummaryDetail {
  id: string;
  title: string;
  dateString?: string | null;
  organizer_email?: string | null;
  summary?: MeetingSummary | null;
}

export interface TranscriptSentence {
  speaker_name?: string | null;
  speaker_id?: string | null;
  text: string;
  start_time?: number | null;
  end_time?: number | null;
}

export interface MeetingTranscript {
  id: string;
  title: string;
  dateString?: string | null;
  transcript_url?: string | null;
  sentences?: TranscriptSentence[] | null;
}

export interface ActiveMeeting {
  id: string;
  title?: string | null;
  organizer_email?: string | null;
  meeting_link?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  privacy?: string | null;
  state?: string | null;
}

export interface SearchMeetingsParams {
  keyword?: string;
  mine?: boolean;
  limit?: number;
  skip?: number;
  fromDate?: string;
  toDate?: string;
  participants?: string[];
  organizers?: string[];
  scope?: "title" | "sentences" | "all";
}

export interface AddToLiveMeetingInput {
  meetingLink: string;
  title?: string;
  meetingPassword?: string;
  duration?: number;
  language?: string;
}

export interface AddToLiveMeetingResult {
  success: boolean;
}

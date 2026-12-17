import { graphqlRequest } from "@/shared/api/graphql-client";
import type {
  ActiveMeeting,
  AddToLiveMeetingInput,
  AddToLiveMeetingResult,
  MeetingListItem,
  MeetingSummaryDetail,
  MeetingTranscript,
  SearchMeetingsParams,
} from "./types";

const GET_TRANSCRIPTS_QUERY = `
  query GetTranscripts(
    $keyword: String
    $scope: String
    $fromDate: DateTime
    $toDate: DateTime
    $limit: Int
    $skip: Int
    $organizers: [String!]
    $participants: [String!]
    $mine: Boolean
  ) {
    transcripts(
      keyword: $keyword
      scope: $scope
      fromDate: $fromDate
      toDate: $toDate
      limit: $limit
      skip: $skip
      organizers: $organizers
      participants: $participants
      mine: $mine
    ) {
      id
      title
      dateString
      duration
      organizer_email
      meeting_link
      summary {
        short_summary
        keywords
        action_items
      }
      meeting_attendees {
        displayName
        email
      }
      participants
    }
  }
`;

const GET_SUMMARY_QUERY = `
  query GetSummaryById($transcriptId: String!) {
    transcript(id: $transcriptId) {
      id
      title
      dateString
      organizer_email
      summary {
        keywords
        action_items
        outline
        shorthand_bullet
        notes
        overview
        bullet_gist
        gist
        short_summary
        short_overview
        meeting_type
        topics_discussed
      }
    }
  }
`;

const GET_TRANSCRIPT_QUERY = `
  query GetTranscriptById($transcriptId: String!) {
    transcript(id: $transcriptId) {
      id
      title
      dateString
      transcript_url
      sentences {
        speaker_name
        speaker_id
        text
        start_time
        end_time
      }
    }
  }
`;

const GET_ACTIVE_MEETINGS_QUERY = `
  query ActiveMeetings {
    active_meetings {
      id
      title
      organizer_email
      meeting_link
      start_time
      end_time
      privacy
      state
    }
  }
`;

const ADD_TO_LIVE_MEETING_MUTATION = `
  mutation AddToLiveMeeting(
    $meetingLink: String!
    $title: String
    $meetingPassword: String
    $duration: Int
    $language: String
  ) {
    addToLiveMeeting(
      meeting_link: $meetingLink
      title: $title
      meeting_password: $meetingPassword
      duration: $duration
      language: $language
    ) {
      success
    }
  }
`;

export async function fetchMeetings(params: SearchMeetingsParams = {}): Promise<MeetingListItem[]> {
  const keyword = params.keyword?.trim() || undefined;
  const data = await graphqlRequest<{ transcripts: MeetingListItem[] | null }>(GET_TRANSCRIPTS_QUERY, {
    keyword,
    scope: keyword ? (params.scope ?? "all") : undefined,
    fromDate: params.fromDate,
    toDate: params.toDate,
    limit: params.limit ?? 25,
    skip: params.skip ?? 0,
    organizers: params.organizers,
    participants: params.participants,
    mine: params.mine,
  });

  return data.transcripts ?? [];
}

export async function fetchMeetingSummary(transcriptId: string): Promise<MeetingSummaryDetail | null> {
  const data = await graphqlRequest<{ transcript: MeetingSummaryDetail | null }>(GET_SUMMARY_QUERY, {
    transcriptId,
  });
  return data.transcript ?? null;
}

export async function fetchMeetingTranscript(transcriptId: string): Promise<MeetingTranscript | null> {
  const data = await graphqlRequest<{ transcript: MeetingTranscript | null }>(GET_TRANSCRIPT_QUERY, {
    transcriptId,
  });
  return data.transcript ?? null;
}

export async function fetchActiveMeetings(): Promise<ActiveMeeting[]> {
  const data = await graphqlRequest<{ active_meetings: ActiveMeeting[] | null }>(GET_ACTIVE_MEETINGS_QUERY);
  return data.active_meetings ?? [];
}

export async function addFredToLiveMeeting(input: AddToLiveMeetingInput): Promise<AddToLiveMeetingResult> {
  const data = await graphqlRequest<{ addToLiveMeeting: AddToLiveMeetingResult }>(ADD_TO_LIVE_MEETING_MUTATION, {
    meetingLink: input.meetingLink.trim(),
    title: input.title?.trim() || undefined,
    meetingPassword: input.meetingPassword?.trim() || undefined,
    duration: input.duration,
    language: input.language?.trim() || undefined,
  });
  return data.addToLiveMeeting;
}

import { getOAuthToken } from "../components/withZoomAuth";
import { findOccurrenceId, type MeetingOccurrence } from "./meetingOccurrences";
import { mergeMeetingResponses, type MeetingListResponse } from "./meetingResponses";

type BaseMeeting = {
  id: string;
  duration: number;
  join_url: string;
  topic: string;
  timezone: string;
  agenda: string;
  uuid: string;
};

export type ScheduledMeeting = BaseMeeting & {
  type: 1 | 2 | 8;
  start_time: string;
  occurrences?: MeetingOccurrence[];
};

export type RecurringMeetingWithNoFixedTime = BaseMeeting & {
  type: 3;
};

export type Meeting = ScheduledMeeting | RecurringMeetingWithNoFixedTime;
export type { timezone } from "./timezones";

const MEETING_LIST_RETRY_ATTEMPTS = 3;
const MEETING_LIST_RETRY_DELAY_MS = 1_000;

type ZoomRequestOptions = {
  method?: "POST" | "PATCH" | "DELETE";
  payload?: unknown;
  token?: string;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(response: Awaited<ReturnType<typeof fetch>>, attempt: number) {
  const retryAfter = response.headers.get("Retry-After");

  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (!Number.isNaN(seconds)) {
      return seconds * 1_000;
    }
  }

  return MEETING_LIST_RETRY_DELAY_MS * attempt;
}

function getZoomRequestHeaders(token = getOAuthToken(), includeJsonContentType = false) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };

  if (includeJsonContentType) {
    headers["Content-Type"] = "application/json";
  }

  return headers;
}

async function fetchZoomApi(url: string, errorPrefix: string, options: ZoomRequestOptions = {}) {
  const hasPayload = options.payload !== undefined;
  const response = await fetch(url, {
    method: options.method,
    headers: getZoomRequestHeaders(options.token, hasPayload),
    body: hasPayload ? JSON.stringify(options.payload) : undefined,
  });

  if (!response.ok) {
    console.error(`${errorPrefix} error: ${await response.text()}`);
    throw new Error(response.statusText);
  }

  return response;
}

async function fetchMeetingList(url: string, errorPrefix: string) {
  for (let attempt = 1; attempt <= MEETING_LIST_RETRY_ATTEMPTS; attempt++) {
    const response = await fetch(url, {
      headers: getZoomRequestHeaders(),
    });

    if (response.ok) {
      return (await response.json()) as MeetingListResponse;
    }

    if (response.status === 429 && attempt < MEETING_LIST_RETRY_ATTEMPTS) {
      const delayMs = getRetryDelayMs(response, attempt);
      await response.text();
      await sleep(delayMs);
      continue;
    }

    console.error(`${errorPrefix} error: ${await response.text()}`);
    throw new Error(response.statusText);
  }

  throw new Error(`${errorPrefix} failed after ${MEETING_LIST_RETRY_ATTEMPTS} attempts`);
}

let upcomingMeetingsPromise: Promise<MeetingListResponse> | undefined;

async function fetchUpcomingMeetings() {
  const hostedMeetingsResponse = await fetchMeetingList(
    "https://api.zoom.us/v2/users/me/meetings?type=upcoming&page_size=300",
    "Fetch meetings",
  );

  try {
    const invitedMeetingsResponse = await fetchMeetingList(
      "https://api.zoom.us/v2/users/me/upcoming_meetings",
      "Fetch upcoming meetings",
    );

    if (Array.isArray(invitedMeetingsResponse.meetings)) {
      return mergeMeetingResponses(hostedMeetingsResponse, invitedMeetingsResponse);
    }
  } catch {
    // Invited meetings are supplementary; fall back to hosted meetings.
  }

  return hostedMeetingsResponse;
}

export async function getUpcomingMeetings() {
  if (!upcomingMeetingsPromise) {
    upcomingMeetingsPromise = fetchUpcomingMeetings().finally(() => {
      upcomingMeetingsPromise = undefined;
    });
  }

  return upcomingMeetingsPromise;
}

// A `#` or `?` in the ID would change the request: "123#" turns `?occurrence_id=…`
// into a URL fragment that is never sent, and the whole series is deleted.
function getMeetingApiUrl(meetingId: string) {
  if (!/^\d+$/.test(meetingId)) {
    throw new Error("Invalid meeting ID: it must contain only digits.");
  }

  return `https://api.zoom.us/v2/meetings/${meetingId}`;
}

export async function getMeeting(meetingId: string) {
  const response = await fetchZoomApi(getMeetingApiUrl(meetingId), "Fetch meeting");
  const data = (await response.json()) as Meeting;
  return data;
}

export async function createInstantMeeting(token: string) {
  const response = await fetchZoomApi("https://api.zoom.us/v2/users/me/meetings", "Create instant meeting", {
    method: "POST",
    payload: { type: 1 },
    token,
  });

  const data = (await response.json()) as Meeting;
  return data;
}

type MeetingPayload = Partial<{
  start_time: string;
  duration: number;
  agenda: string;
  topic: string;
  timezone: string;
}>;

export async function createScheduledMeeting(payload: MeetingPayload) {
  const response = await fetchZoomApi("https://api.zoom.us/v2/users/me/meetings", "Create scheduled meeting", {
    method: "POST",
    payload,
  });

  const data = (await response.json()) as Meeting;
  return data;
}

export async function updateMeeting(meetingId: string, payload: MeetingPayload) {
  await fetchZoomApi(getMeetingApiUrl(meetingId), "Update meeting", {
    method: "PATCH",
    payload,
  });
}

// Every session of a recurring meeting (type 8) shares the same id, so deleting
// by id alone removes the whole series. Pass the session's start time to delete
// only that session; if it can't be found, nothing is deleted.
export async function deleteMeeting(meetingId: string, sessionStartTime?: string) {
  let url = getMeetingApiUrl(meetingId);

  if (sessionStartTime) {
    const meeting = await getMeeting(meetingId);

    if (meeting.type !== 8) {
      throw new Error("This meeting does not have separate sessions. Nothing was deleted.");
    }

    const occurrenceId = findOccurrenceId(meeting.occurrences, sessionStartTime);

    if (!occurrenceId) {
      throw new Error("Could not find this session of the recurring meeting. Nothing was deleted.");
    }

    url += `?occurrence_id=${encodeURIComponent(occurrenceId)}`;
  }

  await fetchZoomApi(url, "Delete meeting", {
    method: "DELETE",
  });
}

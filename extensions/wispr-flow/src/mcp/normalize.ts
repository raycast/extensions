/**
 * Helpers that turn Wispr Flow MCP results into simple objects for the views.
 *
 * Wispr does not publish the exact result shapes, so these helpers accept
 * several likely field names and fall back to showing the raw data.
 */

type Rec = Record<string, unknown>;

export function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function str(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() ? value : undefined;
  if (typeof value === "number") return String(value);
  return undefined;
}

function firstString(rec: Rec, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = str(rec[key]);
    if (value) return value;
  }
  return undefined;
}

function toDate(value: unknown): Date | undefined {
  const text = str(value);
  if (!text) return undefined;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Turns any value into markdown text. Objects become a JSON code block. */
export function toMarkdown(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === "string") return value.trim() ? value : undefined;
  return "```json\n" + JSON.stringify(value, null, 2) + "\n```";
}

export interface ListPage {
  items: Rec[];
  hasMore: boolean;
  nextCursor?: string;
}

export function parseList(json: unknown, keys: string[]): ListPage {
  if (Array.isArray(json)) {
    return { items: json.filter(isRecord), hasMore: false };
  }
  if (!isRecord(json)) return { items: [], hasMore: false };
  let list: unknown[] | undefined;
  for (const key of keys) {
    if (Array.isArray(json[key])) {
      list = json[key] as unknown[];
      break;
    }
  }
  list ??= Object.values(json).find(Array.isArray) as unknown[] | undefined;
  const nextCursor = str(json.next_cursor);
  return {
    items: (list ?? []).filter(isRecord),
    hasMore: json.has_more === true && Boolean(nextCursor),
    nextCursor,
  };
}

function attendeeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (isRecord(entry)) {
        return firstString(entry, ["name", "display_name", "email"]);
      }
      return undefined;
    })
    .filter((name): name is string => Boolean(name));
}

export interface Meeting {
  id: string;
  title: string;
  start?: Date;
  end?: Date;
  attendees: string[];
  attendeeCount?: number;
  hasTranscript?: boolean;
  shareLink?: string;
  summary?: string;
  raw: Rec;
}

export function normalizeMeeting(raw: Rec): Meeting {
  const attendees = attendeeNames(raw.attendees);
  return {
    id: firstString(raw, ["meeting_id", "id"]) ?? "",
    title:
      firstString(raw, ["title", "name", "summary_title"]) ??
      "Untitled meeting",
    start: toDate(
      raw.start_time ?? raw.started_at ?? raw.start ?? raw.created_at,
    ),
    end: toDate(raw.end_time ?? raw.ended_at ?? raw.end),
    attendees,
    attendeeCount:
      typeof raw.attendee_count === "number" ? raw.attendee_count : undefined,
    hasTranscript:
      typeof raw.has_transcript === "boolean" ? raw.has_transcript : undefined,
    shareLink: firstString(raw, ["share_link", "shareLink", "url"]),
    summary: toMarkdown(raw.summary ?? raw.content_excerpt),
    raw,
  };
}

export interface MeetingDetails {
  summary?: string;
  notes?: string;
  attendees: string[];
  shareLink?: string;
  start?: Date;
  end?: Date;
  raw: unknown;
}

/** Reads the result of get_meeting. Falls back to the raw text when it is not JSON. */
export function normalizeMeetingDetails(
  json: unknown,
  text: string,
): MeetingDetails {
  let rec: Rec = isRecord(json) ? json : {};
  if (isRecord(rec.meeting)) rec = rec.meeting;
  if (!isRecord(json)) {
    return { summary: text || undefined, attendees: [], raw: text };
  }
  return {
    summary: toMarkdown(rec.summary),
    notes: toMarkdown(rec.content ?? rec.notes),
    attendees: attendeeNames(rec.attendees),
    shareLink: firstString(rec, ["share_link", "shareLink"]),
    start: toDate(rec.start_time ?? rec.started_at ?? rec.start),
    end: toDate(rec.end_time ?? rec.ended_at ?? rec.end),
    raw: json,
  };
}

export interface CalendarEvent {
  id: string;
  title: string;
  start?: Date;
  end?: Date;
  attendees: string[];
  attendeeCount?: number;
  conferenceUrl?: string;
  preread?: string;
  raw: Rec;
}

export function normalizeEvent(raw: Rec): CalendarEvent {
  return {
    id: firstString(raw, ["calendar_id", "id"]) ?? "",
    title: firstString(raw, ["title", "summary", "name"]) ?? "Untitled event",
    start: toDate(raw.start_time ?? raw.start ?? raw.starts_at),
    end: toDate(raw.end_time ?? raw.end ?? raw.ends_at),
    attendees: attendeeNames(raw.attendees),
    attendeeCount:
      typeof raw.attendee_count === "number" ? raw.attendee_count : undefined,
    conferenceUrl: firstString(raw, [
      "conference_url",
      "conferenceUrl",
      "meeting_url",
    ]),
    preread: toMarkdown(raw.preread),
    raw,
  };
}

export interface ScratchpadNote {
  id: string;
  title: string;
  modified?: Date;
  preview?: string;
  raw: Rec;
}

export function normalizeNote(raw: Rec): ScratchpadNote {
  return {
    id: firstString(raw, ["note_id", "id"]) ?? "",
    title: firstString(raw, ["title", "name"]) ?? "Untitled note",
    modified: toDate(raw.updated_at ?? raw.modified_at ?? raw.created_at),
    preview: firstString(raw, [
      "content_excerpt",
      "preview",
      "snippet",
      "excerpt",
    ]),
    raw,
  };
}

export function formatDateTime(date: Date | undefined): string {
  if (!date) return "";
  return date.toLocaleString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDay(date: Date | undefined): string {
  if (!date) return "Undated";
  return date.toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatTime(date: Date | undefined): string {
  if (!date) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

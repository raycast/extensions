// Public wire contract for the Reassign REST API (/api/v1).
// This repo becomes public and cannot import the private server code.
// So the small, stable contract lives here. Branch on `code`, never on prose.

export const WEB_BASE = "https://reassign.app";
export const API_BASE = `${WEB_BASE}/api/v1`;
export const CLIENT_ID = "reassign-raycast";
export const OAUTH_RESOURCE = API_BASE;
export const AUTHORIZE_URL = `${WEB_BASE}/api/oauth/authorize`;
export const TOKEN_URL = `${WEB_BASE}/api/oauth/token`;
export const SCOPES = "events:read events:write";
export const RAYCAST_REDIRECT = "https://raycast.com/redirect?packageName=Extension";

/** The plan settings page. A `permission` refusal links here to manage the subscription. */
export const PLAN_URL = `${WEB_BASE}/settings/plan`;

/**
 * Deep link to a day in the web app. Pass an event id to open that event —
 * the dial reads `?event=<id>` on load and opens the event editor. The dial knows
 * a repeating block by its series id, and `eventDate` names the day.
 */
export function webDayUrl(dateISO: string, eventId?: string): string {
  const base = `${WEB_BASE}/${dateISO}`;
  if (!eventId) return base;
  // `splitOccurrenceId` has the same pattern, but schedule-model.ts imports this file.
  const occurrence = /^(.+)@(\d{4}-\d{2}-\d{2})$/.exec(eventId);
  if (!occurrence) return `${base}?event=${encodeURIComponent(eventId)}`;
  return `${base}?event=${encodeURIComponent(occurrence[1])}&eventDate=${occurrence[2]}`;
}

// The refusal codes that the client uses. `toClientCode` reads `plan_required` as `permission`. Only `permission` shows the subscription gate.
export type ErrorCode =
  | "unauthorized"
  | "permission"
  | "scope"
  | "stale"
  | "read_only"
  | "not_found"
  | "validation"
  | "conflict"
  | "batch_rejected"
  | "rate_limited"
  | "internal";

// Server text limits (characters). A longer value is a 422, so check first.
export const MAX_NAME_LENGTH = 200;
export const MAX_NOTES_LENGTH = 2000;
// The raw text of one AI Inbox capture (`capture_text`).
export const MAX_CAPTURE_TEXT_LENGTH = 2000;
export const MAX_FEEDBACK_LENGTH = 4000;
// The search query and the AI command input (reassign#2109).
export const MAX_SEARCH_QUERY_LENGTH = 200;
export const MAX_COMMAND_INPUT = 10_000;

// Span limits (minutes). A stored span is 5 min to 168 h. A duration (Inbox, a
// flexible block) is at most one day. The Add form also caps an exact block at
// one day, because the planning window is at most 24 h.
export const MIN_SPAN_MINUTES = 5;
export const MAX_SPAN_MINUTES = 168 * 60;
export const MAX_DURATION_MINUTES = 24 * 60;

export const EVENT_KINDS = ["blocking", "non_blocking", "reference"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export const REFLECT_STATUSES = ["kept", "skipped", "changed", "added"] as const;
export type ReflectStatus = (typeof REFLECT_STATUSES)[number];

// How a one-way copy shows the block in its calendar. An omitted key keeps the calendar default.
export const MIRROR_STYLES = ["full", "private", "busy"] as const;
export type MirrorStyle = (typeof MIRROR_STYLES)[number];

export function isEventKind(value: unknown): value is EventKind {
  return (EVENT_KINDS as readonly unknown[]).includes(value);
}

export function isMirrorStyle(value: unknown): value is MirrorStyle {
  return (MIRROR_STYLES as readonly unknown[]).includes(value);
}

/** A set priority: 1 low to 4 urgent. The server stores 0 as none. */
export type Priority = 1 | 2 | 3 | 4;

export const PRIORITY_LABELS: Record<Priority, string> = { 1: "Low", 2: "Medium", 3: "High", 4: "Urgent" };

// The set priorities, highest first, in the order that a menu shows them.
export const PRIORITIES_DESC: readonly Priority[] = [4, 3, 2, 1];

export function isPriority(value: unknown): value is Priority {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 4;
}

export const PATHS = {
  schedule: "/schedule",
  events: "/events",
  eventsSearch: "/events/search",
  actionsUndo: "/actions/undo",
  inbox: "/inbox",
  calendars: "/calendars",
  feedback: "/feedback",
  command: "/command",
  commandApply: "/command/apply",
} as const;

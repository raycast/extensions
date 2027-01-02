/**
 * Pure helpers for creating a Google Calendar event with a Meet link. No Raycast imports, so
 * `npx tsx src/google-event.test.ts` runs them with plain Node.
 */

/* ------------------------------------------------------------------ *
 * Calendar identity
 * ------------------------------------------------------------------ */

const CALDAV_PATH = /^\/caldav\/v2\/([^/]+)\/events\/?$/;

/**
 * Google calendar ID from EventKit's CalDAV collection path (`/caldav/v2/<id>/events/`, the
 * helper's `caldavPath`), or undefined for calendars that aren't Google's. Every Google calendar
 * ID contains an "@" (an address, or `…@group.calendar.google.com`). Requiring one also refuses
 * the `primary` alias and path segments like `..`, which would write somewhere the user didn't pick.
 */
export function googleCalendarId(caldavPath: string | undefined): string | undefined {
  const m = caldavPath?.match(CALDAV_PATH);
  if (!m) return undefined;
  let id: string;
  try {
    id = decodeURIComponent(m[1]);
  } catch {
    return undefined;
  }
  return id.includes("@") && !id.includes("/") ? id : undefined;
}

/* ------------------------------------------------------------------ *
 * Setup
 * ------------------------------------------------------------------ */

/** A Google OAuth client ID: `<project number>-<id>.apps.googleusercontent.com`. */
export function validClientId(s: string): boolean {
  return /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(s);
}

/** The EventKit account name as Google's `login_hint`, when it's an email address. */
export function loginHint(sourceTitle: string): string | undefined {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sourceTitle) ? sourceTitle : undefined;
}

/**
 * Adds Google's `authuser`, so a link opens in the account that made the event rather than the
 * browser's default one (a browser can be signed in to several).
 */
export function withAuthUser(url: string, email: string | undefined): string {
  if (!email) return url;
  return `${url}${url.includes("?") ? "&" : "?"}authuser=${encodeURIComponent(email)}`;
}

/** Google Calendar on the web, on the given day, in the given account when it's known. */
export function googleCalendarDayUrl(d: Date, email?: string): string {
  return withAuthUser(
    `https://calendar.google.com/calendar/r/day/${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`,
    email,
  );
}

/* ------------------------------------------------------------------ *
 * Request body
 * ------------------------------------------------------------------ */

export interface MeetEventInput {
  title: string;
  start: Date;
  /** For all-day events, the start of the last day (inclusive), as the parser returns it. */
  end: Date;
  allDay: boolean;
  location?: string;
  /** IANA zone, e.g. `Intl.DateTimeFormat().resolvedOptions().timeZone`. */
  timeZone: string;
  /** Unique per attempt; Google creates at most one conference per request ID. */
  requestId: string;
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The `events.insert` body: the event, no attendees, and a request for a Meet conference. */
export function meetEventBody(e: MeetEventInput): Record<string, unknown> {
  const when = e.allDay
    ? {
        start: { date: ymd(e.start) },
        // Google's all-day end date is exclusive: the day after the last day
        end: { date: ymd(new Date(e.end.getFullYear(), e.end.getMonth(), e.end.getDate() + 1)) },
      }
    : {
        start: { dateTime: e.start.toISOString(), timeZone: e.timeZone },
        end: { dateTime: e.end.toISOString(), timeZone: e.timeZone },
      };
  return {
    summary: e.title,
    ...(e.location ? { location: e.location } : {}),
    ...when,
    conferenceData: {
      createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } },
    },
  };
}

/* ------------------------------------------------------------------ *
 * Response
 * ------------------------------------------------------------------ */

/** The fields CalNav reads from an `events.insert` or `events.get` response. */
export interface GoogleEvent {
  id: string;
  htmlLink: string;
  iCalUID: string;
  hangoutLink?: string;
  /** The account that created it: shown, so a wrong account is visible. */
  creator?: { email?: string };
  conferenceData?: {
    createRequest?: { status?: { statusCode?: string } };
    entryPoints?: { entryPointType?: string; uri?: string }[];
  };
}

export type MeetStatus = "ready" | "pending" | "failed";

/** Whether Google has attached the Meet link yet, and the link once it has. */
export function meetState(ev: GoogleEvent): { status: MeetStatus; link?: string } {
  if (ev.conferenceData?.createRequest?.status?.statusCode === "pending") return { status: "pending" };
  const link = ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri;
  return link ? { status: "ready", link } : { status: "failed" };
}

/* ------------------------------------------------------------------ *
 * Failures
 * ------------------------------------------------------------------ */

export type Failure =
  /** The request never reached Google, so nothing was created. */
  | { kind: "not-sent"; detail: string }
  /** The request may have reached Google: the event may exist. Never retried automatically. */
  | { kind: "unknown"; detail: string }
  /** 2xx: Google created the event, but its reply couldn't be read. */
  | { kind: "created-unread"; detail: string }
  /** 401: Google rejected the token before doing anything. Sign in again and retry once. */
  | { kind: "auth" }
  /** 403/404 about access: the signed-in account can't write to this calendar. Nothing was created. */
  | { kind: "no-access"; detail: string }
  /** The token lacks calendar access (left unchecked on Google's consent screen). Nothing was created. */
  | { kind: "scope" }
  /** Any other 4xx (bad request, rate limit, API not enabled): nothing was created. */
  | { kind: "rejected"; detail: string };

/** Whether the event may exist after this failure, so creating it again could duplicate it. */
export function mayExist(f: Failure): boolean {
  return f.kind === "unknown" || f.kind === "created-unread";
}

/**
 * `cause.code`s Node's fetch reports when it never connected, so nothing was sent. Anything else
 * (a dropped socket, a timeout, a reset, TLS) may have happened after Google received the request.
 */
const NOT_SENT = new Set([
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const redact = (s: string) => s.replace(/Bearer\s+\S+/gi, "Bearer …");

export function fetchFailure(err: unknown): Failure {
  const e = (err ?? {}) as {
    name?: string;
    message?: string;
    cause?: { code?: string; message?: string; errors?: unknown[] };
  };
  const cause = e.cause;
  const detail = redact(cause?.message || cause?.code || e.message || String(err));
  // Node tries every address of a dual-stack host and reports an AggregateError when all of them
  // fail to connect: nothing was sent either
  if (Array.isArray(cause?.errors) || (cause?.code && NOT_SENT.has(cause.code))) return { kind: "not-sent", detail };
  if (e.name === "TimeoutError") return { kind: "unknown", detail: "Google didn't answer within 15 seconds." };
  return { kind: "unknown", detail };
}

const ACCESS_REASONS = new Set(["requiredAccessLevel", "forbidden", "notFound", "forbiddenForNonOrganizer"]);

/** Classifies a non-2xx reply. Google's envelope: `{"error": {"code", "message", "errors": [{"reason"}]}}`. */
export function httpFailure(status: number, body: string): Failure {
  let message = "";
  let reason = "";
  try {
    const j = JSON.parse(body) as { error?: { message?: string; errors?: { reason?: string }[] } };
    message = j.error?.message ?? "";
    reason = j.error?.errors?.[0]?.reason ?? "";
  } catch {
    message = body.trim().slice(0, 200);
  }
  const detail = message || `HTTP ${status}`;
  if (status === 401) return { kind: "auth" };
  if (status === 403 && reason === "insufficientPermissions") return { kind: "scope" };
  if (status === 404 || (status === 403 && ACCESS_REASONS.has(reason))) return { kind: "no-access", detail };
  if (status >= 400 && status < 500) return { kind: "rejected", detail };
  return { kind: "unknown", detail }; // 3xx (redirects aren't followed) and 5xx
}

/** Toast copy for a failure. `calendar` is the calendar's title. */
export function failureText(f: Failure, calendar: string): { title: string; message: string } {
  switch (f.kind) {
    case "not-sent":
      return { title: "Couldn't reach Google", message: `Nothing was created. ${f.detail}` };
    case "unknown":
      return {
        title: "Google may have created the event",
        message: `Check Google Calendar on the web before trying again (Calendar on this Mac can lag). ${f.detail}`,
      };
    case "created-unread":
      return {
        title: "Created, but Google's reply was cut off",
        message: "Open Google Calendar for the Meet link. Don't create it again.",
      };
    case "auth":
      return { title: "Google sign-in didn't work", message: "Nothing was created. Press ⌘↵ to sign in again." };
    case "no-access":
      return {
        title: `The Google account you signed in with can't write to ${calendar}`,
        message: `Nothing was created. Reconnect with the account that owns it. (${f.detail})`,
      };
    case "scope":
      return {
        title: "Plainday wasn't allowed to add events",
        message: "Nothing was created. Reconnect, and allow access to your calendar events when Google asks.",
      };
    case "rejected":
      return { title: "Google refused the event", message: `Nothing was created. ${f.detail}` };
  }
}

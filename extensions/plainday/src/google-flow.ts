/**
 * Creating a Meet event in Google Calendar, apart from Raycast: the account's sign-in is handed in
 * (Raycast's OAuthService in the extension, see google.ts), so `npx tsx src/google-flow.test.ts` runs
 * the whole flow against a local stand-in for Google with plain Node.
 */
import { Failure, fetchFailure, GoogleEvent, httpFailure, meetState, MeetStatus } from "./google-event";

export const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const API = "https://www.googleapis.com/calendar/v3";
const REVOKE = "https://oauth2.googleapis.com/revoke";
const TIMEOUT_MS = 15000;
const REVOKE_TIMEOUT_MS = 5000;
const POLL_DELAY_MS = 1000;
const POLLS = 5;

/** A Google calendar as EventKit sees it: its Google ID and the EventKit source (account) holding it. */
export interface GoogleTarget {
  calendarId: string;
  sourceId: string;
  /** The account's name in Calendar (EventKit source title), shown when signing in. */
  sourceTitle: string;
  calendarTitle: string;
}

export interface CreatedMeet {
  event: GoogleEvent;
  meet: MeetStatus;
  meetLink?: string;
}

/** Lets the caller offer Cancel while signing in, and stop before anything is sent. */
export interface CreateHooks {
  /** Called before each sign-in, which may wait on the browser indefinitely. */
  signingIn(): void;
  /** Called once signed in, right before the insert is sent. Throw GoogleCancelledError to stop. */
  beforeSend(): void;
}

/** What the flow needs from a Google account's saved sign-in. */
export interface SignIn {
  /** The saved access token, refreshed, or from a new sign-in (which may wait on the browser). */
  authorize(): Promise<string>;
  /** The scopes the saved token was granted, when known. */
  grantedScope(): Promise<string | undefined>;
  removeTokens(): Promise<void>;
}

/** Endpoints and timings; the defaults are Google's. Tests point them at a local server. */
export interface FlowOptions {
  api?: string;
  revokeUrl?: string;
  timeoutMs?: number;
  pollDelayMs?: number;
}

/** A Calendar API call failed; `failure.kind` says whether the event may exist. */
export class GoogleCreateError extends Error {
  readonly failure: Failure;
  constructor(failure: Failure) {
    super("detail" in failure ? failure.detail : failure.kind);
    this.name = "GoogleCreateError";
    this.failure = failure;
  }
}

/** The Google client ID preference is empty or malformed. Nothing was sent. */
export class GoogleSetupError extends Error {
  readonly empty: boolean;
  constructor(empty: boolean) {
    super(empty ? "No Google client ID in Navigate Calendar's settings" : "The Google client ID doesn't look right");
    this.name = "GoogleSetupError";
    this.empty = empty;
  }
}

/** Signing in, or refreshing the token, failed. Nothing was sent to the Calendar API. */
export class GoogleSignInError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleSignInError";
  }
}

/** The user cancelled while signing in. Nothing was sent. */
export class GoogleCancelledError extends Error {
  constructor() {
    super("Cancelled");
    this.name = "GoogleCancelledError";
  }
}

/** A usable access token for the calendar's account: the saved one, refreshed, or from a new sign-in. */
export async function signInWith(s: SignIn): Promise<string> {
  let token: string;
  try {
    token = await s.authorize();
  } catch (e) {
    throw new GoogleSignInError((e as Error).message);
  }
  // Google lets the user untick calendar access on the consent screen; don't keep a useless token
  const granted = await s.grantedScope();
  if (granted !== undefined && !granted.split(" ").includes(SCOPE)) {
    await s.removeTokens();
    throw new GoogleCreateError({ kind: "scope" });
  }
  // fetch quotes an invalid header value in its error message, so never hand it one
  if (!/^[\x21-\x7e]+$/.test(token)) throw new GoogleSignInError("Google returned an unusable token.");
  return token;
}

/** Revokes the account's grant at Google (best effort) and forgets it, so the next ⌘↵ signs in afresh. */
export async function revokeAndForget(
  token: string | undefined,
  removeTokens: () => Promise<void>,
  opts: FlowOptions = {},
): Promise<void> {
  if (token) {
    try {
      await fetch(opts.revokeUrl ?? REVOKE, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }).toString(),
        signal: AbortSignal.timeout(opts.timeoutMs ?? REVOKE_TIMEOUT_MS),
      });
    } catch {
      // best effort: the local token is removed either way
    }
  }
  await removeTokens();
}

export async function callApi(
  token: string,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts: FlowOptions = {},
): Promise<GoogleEvent> {
  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    res = await fetch(`${opts.api ?? API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      // A followed redirect would re-send the POST elsewhere and blur whether Google got it
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? TIMEOUT_MS),
    });
  } catch (e) {
    throw new GoogleCreateError(fetchFailure(e));
  }
  if (!res.ok) {
    let text = "";
    try {
      text = await res.text();
    } catch {
      // classified by status alone
    }
    throw new GoogleCreateError(httpFailure(res.status, text));
  }
  // 2xx: the event exists from here on, even if its reply can't be read
  try {
    return JSON.parse(await res.text()) as GoogleEvent;
  } catch (e) {
    throw new GoogleCreateError({ kind: "created-unread", detail: (e as Error).message });
  }
}

/**
 * Inserts the event (`body`, from meetEventBody) into the Google calendar with a Meet conference,
 * signing in first when needed. No attendees and no invitations (`sendUpdates=none`).
 */
export async function insertMeetEvent(
  s: SignIn,
  calendarId: string,
  body: Record<string, unknown>,
  hooks: CreateHooks,
  opts: FlowOptions = {},
): Promise<CreatedMeet> {
  const cal = `/calendars/${encodeURIComponent(calendarId)}/events`;
  const insert = `${cal}?conferenceDataVersion=1&sendUpdates=none`;

  hooks.signingIn();
  let token = await signInWith(s);
  hooks.beforeSend();
  let event: GoogleEvent;
  try {
    event = await callApi(token, "POST", insert, body, opts);
  } catch (err) {
    // A 401 means Google refused the token before creating anything: sign in again, retry once
    if (!(err instanceof GoogleCreateError && err.failure.kind === "auth")) throw err;
    await s.removeTokens();
    hooks.signingIn();
    token = await signInWith(s);
    hooks.beforeSend();
    event = await callApi(token, "POST", insert, body, opts);
  }

  // Google usually attaches the Meet link at once. If it says "pending", check back briefly, with
  // the same token: a refresh failing here must not start a sign-in after the event exists
  let state = meetState(event);
  for (let i = 0; i < POLLS && state.status === "pending"; i++) {
    await new Promise((r) => setTimeout(r, opts.pollDelayMs ?? POLL_DELAY_MS));
    try {
      event = await callApi(token, "GET", `${cal}/${encodeURIComponent(event.id)}`, undefined, opts);
      state = meetState(event);
    } catch {
      break; // the event exists either way; report what we have
    }
  }
  return { event, meet: state.status, meetLink: state.link };
}

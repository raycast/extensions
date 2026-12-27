import { getPreferenceValues } from "@raycast/api";
import { OAuthService } from "@raycast/utils";
import { randomUUID } from "crypto";
import { loginHint, meetEventBody, MeetEventInput, validClientId } from "./google-event";
import {
  CreatedMeet,
  CreateHooks,
  GoogleSetupError,
  GoogleTarget,
  insertMeetEvent,
  revokeAndForget,
  SCOPE,
  SignIn,
} from "./google-flow";

export {
  GoogleCancelledError,
  GoogleCreateError,
  GoogleSetupError,
  GoogleSignInError,
  type CreatedMeet,
  type CreateHooks,
  type GoogleTarget,
} from "./google-flow";

function clientId(): string {
  return (getPreferenceValues<Preferences.NavigateCalendar>().googleClientId ?? "").trim();
}

/** One saved token per Google account, keyed by the account's EventKit source. */
function service(t: GoogleTarget): OAuthService {
  const hint = loginHint(t.sourceTitle);
  return OAuthService.google({
    clientId: clientId(),
    scope: SCOPE,
    providerId: `google-${t.sourceId}`,
    providerName: `Google (${t.sourceTitle})`,
    description: `Sign in to the Google account for “${t.sourceTitle}” to add Meet links to its calendars.`,
    // Always show Google's account chooser, so a browser signed in to another account isn't reused silently
    extraParameters: { prompt: "select_account", ...(hint ? { login_hint: hint } : {}) },
  });
}

function signInFor(svc: OAuthService): SignIn {
  return {
    authorize: () => svc.authorize(),
    grantedScope: async () => (await svc.client.getTokens())?.scope,
    removeTokens: () => svc.client.removeTokens(),
  };
}

/** Revokes the account's grant at Google (best effort) and forgets it, so the next ⌘↵ signs in afresh. */
export async function signOut(t: GoogleTarget): Promise<void> {
  const svc = service(t);
  const tokens = await svc.client.getTokens();
  await revokeAndForget(tokens?.refreshToken ?? tokens?.accessToken, () => svc.client.removeTokens());
}

/**
 * Creates the event in Google Calendar with a Meet conference, signing in to the calendar's
 * account first when needed. No attendees and no invitations (`sendUpdates=none`).
 */
export async function createMeetEvent(
  t: GoogleTarget,
  e: Pick<MeetEventInput, "title" | "start" | "end" | "allDay" | "location">,
  hooks: CreateHooks,
): Promise<CreatedMeet> {
  const id = clientId();
  if (!validClientId(id)) throw new GoogleSetupError(!id);
  const body = meetEventBody({
    ...e,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    requestId: randomUUID(),
  });
  return insertMeetEvent(signInFor(service(t)), t.calendarId, body, hooks);
}

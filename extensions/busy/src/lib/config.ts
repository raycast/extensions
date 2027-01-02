import { getPreferenceValues } from "@raycast/api";
import { BusyLogin, parseLogin } from "./login";

export const BUSY_APP_URL = "https://app.busy.no";
export const BUSY_API_URL = "https://app.busy.no/api/v1";
export const FIREBASE_TOKEN_URL = "https://securetoken.googleapis.com/v1/token";

export interface Office {
  name: string;
  /** Busy workspace ID */
  id: string;
  /** Your own user ID in this workspace */
  myUserId: string;
}

/** Reads the Busy login from preferences. Throws `LoginError` with a readable message when it is wrong. */
export function getLogin(): BusyLogin {
  return parseLogin(getPreferenceValues<Preferences>().busyLogin ?? "");
}

export function timelineUrl(officeId: string, userId: string): string {
  return `${BUSY_APP_URL}/timeline/${officeId}/users/${userId}`;
}

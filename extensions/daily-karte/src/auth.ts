import type { OAuth } from "@raycast/api";
import { OAuthService, getAccessToken, withAccessToken } from "@raycast/utils";
import { requestJSON, ServiceError } from "./lib/http";
import { firebaseSession, googleOptions, readConfig } from "./lib/session";
import type { Session } from "./types";
import { APP_CONFIG } from "./service";

const config = readConfig(APP_CONFIG);
const google = OAuthService.google(googleOptions(config));
export const withGoogleAccess = withAccessToken(google);

let pending: Promise<Session> | undefined;

export async function getSession(): Promise<Session> {
  getAccessToken();
  if (pending) return pending;
  // The wrapper authenticates the root, while authorize refreshes long-lived forms through the SDK.
  pending = google.authorize().then((token) => firebaseSession(config, token));
  try {
    return await pending;
  } finally {
    pending = undefined;
  }
}

export async function getWidgetSession(): Promise<Session | null> {
  const tokens = await google.client.getTokens();
  if (!tokens?.accessToken) return null;
  if (!tokens.isExpired()) return firebaseSession(config, tokens.accessToken);
  if (!tokens.refreshToken) return null;

  // OAuthService.authorize() can open a sign-in prompt if a refresh fails.
  // Automatic widget runs can only refresh an existing login silently.
  try {
    const refreshed = await requestJSON<OAuth.TokenResponse>(google.refreshTokenUrl ?? google.tokenUrl, {
      method: "POST",
      body: new URLSearchParams({
        client_id: google.clientId,
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
      }),
    });
    if (!refreshed.access_token) throw new Error("Google did not return an access token.");
    // A user may have signed out or switched accounts during the request.
    if ((await google.client.getTokens())?.refreshToken !== tokens.refreshToken) return null;
    await google.client.setTokens({ ...refreshed, refresh_token: refreshed.refresh_token ?? tokens.refreshToken });
    return firebaseSession(config, refreshed.access_token);
  } catch (error) {
    if (error instanceof ServiceError && error.code === "invalid_grant") return null;
    throw error;
  }
}

export async function signInWidget() {
  const tokens = await google.client.getTokens();
  if (tokens?.isExpired()) await google.client.removeTokens();
  await google.authorize();
}

import { getPreferenceValues, OAuth } from "@raycast/api";
import { getAccessToken, withAccessToken } from "@raycast/utils";
import type { ComponentType } from "react";

const AUTH_BASE = "https://api.daily.dev/auth/oauth2";
// A public client (PKCE, no secret) described by a Client ID Metadata Document hosted on docs.daily.dev.
const CLIENT_ID = "https://docs.daily.dev/oauth/raycast-client.json";
// Tokens must be issued for the REST API, so every authorize, token and refresh request names it.
const RESOURCE = "https://api.daily.dev/public/v1";
// `write` is needed for bookmarks; `offline_access` returns a refresh token so users stay signed in.
const SCOPE = "read write offline_access";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "daily.dev",
  providerIcon: "extension-icon.png",
  providerId: "daily-dev",
  description: "Sign in with your daily.dev account to read your feed and manage your bookmarks.",
});

class TokenRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "TokenRequestError";
  }
}

async function requestTokens(params: Record<string, string>): Promise<OAuth.TokenResponse> {
  const response = await fetch(`${AUTH_BASE}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: CLIENT_ID, resource: RESOURCE, ...params }),
  });
  if (!response.ok) {
    throw new TokenRequestError(
      `daily.dev sign-in failed (${response.status}): ${await response.text()}`,
      response.status,
    );
  }
  return (await response.json()) as OAuth.TokenResponse;
}

/** 400 (invalid_grant) and 401 mean daily.dev no longer accepts the refresh token, so signing in again is the fix. */
function isRejectedRefresh(error: unknown): boolean {
  return error instanceof TokenRequestError && (error.status === 400 || error.status === 401);
}

async function authorize(): Promise<string> {
  const tokenSet = await client.getTokens();
  if (tokenSet?.accessToken) {
    if (!tokenSet.isExpired()) return tokenSet.accessToken;
    if (tokenSet.refreshToken) {
      try {
        // daily.dev rotates refresh tokens, so the response carries the next one and replaces the stored set.
        const tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: tokenSet.refreshToken });
        // Keep the current refresh token if the response does not include a new one.
        await client.setTokens({ ...tokens, refresh_token: tokens.refresh_token ?? tokenSet.refreshToken });
        return tokens.access_token;
      } catch (error) {
        // A network error, rate limit or server error is temporary: keep the tokens so the next run can retry.
        if (!isRejectedRefresh(error)) {
          console.error(error);
          throw new Error("Could not refresh your daily.dev sign-in. Check your connection and try again.");
        }
        // An expired or revoked refresh token means signing in again.
      }
    }
    await client.removeTokens();
  }

  const authRequest = await client.authorizationRequest({
    endpoint: `${AUTH_BASE}/authorize`,
    clientId: CLIENT_ID,
    scope: SCOPE,
    extraParameters: { resource: RESOURCE },
  });
  const { authorizationCode } = await client.authorize(authRequest);
  const tokens = await requestTokens({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: authRequest.codeVerifier,
    redirect_uri: authRequest.redirectURI,
  });
  await client.setTokens(tokens);
  return tokens.access_token;
}

/** Wraps a command so it signs in with daily.dev first, unless a personal access token is set in the preferences. */
export function withDailyDevAuth<T extends object>(Command: ComponentType<T>) {
  const personalAccessToken = getPreferenceValues<Preferences>().apiToken?.trim() || undefined;
  return withAccessToken<T>({ authorize, personalAccessToken })(Command);
}

export function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${getAccessToken().token}`, Accept: "application/json" };
}

/**
 * Called when the API rejects the token. A rejected sign-in is cleared so the next run signs in again;
 * a rejected personal access token has to be fixed in the preferences.
 */
export async function handleRejectedToken(): Promise<"oauth" | "personal"> {
  let type: "oauth" | "personal" = "oauth";
  try {
    type = getAccessToken().type;
  } catch {
    // Not signed in yet: nothing to clear.
  }
  if (type === "oauth") await client.removeTokens();
  return type;
}

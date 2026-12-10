import { createHash } from "node:crypto";

import { OAuthService } from "@raycast/utils";

/** The user has to sign in from the widget before it can load data. */
export class WidgetSetupRequired extends Error {}

/**
 * Identifies the stored credentials without exposing them. Keying cached data by it means one account's issues are
 * never shown for another, even when a refresh fails after switching accounts.
 */
export async function getAccountKey(service: OAuthService) {
  const tokens = service.personalAccessToken ? undefined : await service.client.getTokens();
  const credential = service.personalAccessToken ?? tokens?.refreshToken ?? tokens?.accessToken;
  return credential ? createHash("sha256").update(credential).digest("hex").slice(0, 16) : "signed-out";
}

/** Explicit sign-in uses the normal authorization view, without launching a command. */
export async function signInWidget(service: OAuthService) {
  const tokens = await service.client.getTokens();
  // OAuthService reuses access tokens without a refresh token, even when they have expired.
  if (tokens?.isExpired() && !tokens.refreshToken) await service.client.removeTokens();
  await service.authorize();
}

/** Refresh an existing login without ever opening an authorization prompt in the background. */
export async function authorizeWidget(service: OAuthService, signal?: AbortSignal) {
  if (service.personalAccessToken) {
    service.onAuthorize?.({ token: service.personalAccessToken, type: "personal" });
    return;
  }
  let tokens = await service.client.getTokens();
  if (!tokens?.accessToken) throw new WidgetSetupRequired("Log into your account.");
  if (tokens.isExpired()) {
    if (!tokens.refreshToken) throw new WidgetSetupRequired("Log in again.");
    const values = { client_id: service.clientId, refresh_token: tokens.refreshToken, grant_type: "refresh_token" };
    const encoded = service.bodyEncoding === "url-encoded";
    const response = await fetch(service.refreshTokenUrl ?? service.tokenUrl, {
      method: "POST",
      signal,
      headers: { "Content-Type": encoded ? "application/x-www-form-urlencoded" : "application/json" },
      body: encoded ? new URLSearchParams(values) : JSON.stringify(values),
    });
    if (response.status === 400 || response.status === 401) throw new WidgetSetupRequired("Log in again.");
    if (!response.ok) throw new Error("Could not refresh the account. Will retry in the background.");
    const refreshed = service.tokenRefreshResponseParser(await response.json());
    if (!refreshed.access_token) throw new WidgetSetupRequired("Log in again.");
    await service.client.setTokens({ ...refreshed, refresh_token: refreshed.refresh_token ?? tokens.refreshToken });
    tokens = await service.client.getTokens();
  }
  if (!tokens?.accessToken) throw new WidgetSetupRequired("Log into your account.");
  service.onAuthorize?.({ token: tokens.accessToken, type: "oauth", idToken: tokens.idToken });
}

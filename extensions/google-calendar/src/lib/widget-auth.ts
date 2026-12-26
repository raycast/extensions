import type { OAuth } from "@raycast/api";

import { timeoutError } from "./agenda";
import { google } from "./google";

/** The longest a token refresh may take, even when the widget's deadline allows more. */
const REFRESH_TIMEOUT_MS = 10_000;

function validToken(tokens?: OAuth.TokenSet) {
  return tokens?.accessToken && (tokens.expiresIn === undefined || !tokens.isExpired())
    ? tokens.accessToken
    : undefined;
}

// OAuthService.authorize() opens the Google consent screen when a refresh fails, and widgets may only do that from an
// action. So the widget refreshes the stored token itself and never calls authorize() while it loads.
async function refresh(tokens: OAuth.TokenSet, timeoutMs: number) {
  const body = new URLSearchParams({
    client_id: google.clientId,
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken ?? "",
  });
  let response: Response;
  try {
    response = await fetch(google.refreshTokenUrl ?? google.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(Math.max(1, Math.min(REFRESH_TIMEOUT_MS, Math.floor(timeoutMs)))),
    });
  } catch (error) {
    // An aborted refresh means the deadline ran out, which the widget shows as a load error with Retry.
    if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) throw timeoutError();
    throw error;
  }
  const updated = response.ok ? google.tokenRefreshResponseParser(await response.json()) : undefined;

  // A command may have refreshed, signed out, or switched accounts while the request was in flight.
  const current = await google.client.getTokens();
  if (current?.accessToken !== tokens.accessToken || current.refreshToken !== tokens.refreshToken) {
    return validToken(current);
  }

  // Only a rejected grant needs a new sign-in. Timeouts, rate limits and outages are retried on the next refresh.
  if ([400, 401, 403].includes(response.status)) return;
  if (!updated?.access_token) throw new Error("Could not refresh Google credentials.");

  await google.client.setTokens({ ...updated, refresh_token: updated.refresh_token ?? tokens.refreshToken });
  return updated.access_token;
}

let pending: { refreshToken: string; result: Promise<string | undefined> } | undefined;

/**
 * The stored Google access token for the widget, refreshed in the background when it has expired.
 * Returns `undefined` when the user isn't signed in or has to sign in again.
 * `timeoutMs` is the time left on the widget's deadline: a refresh never waits longer than that (or 10 seconds),
 * and fails with a timeout error when it runs out, so the widget can show Retry before Raycast's own cutoff.
 */
export async function getWidgetAccessToken(timeoutMs = REFRESH_TIMEOUT_MS) {
  const tokens = await google.client.getTokens();
  const token = validToken(tokens);
  if (token || !tokens?.accessToken) return token;
  if (!tokens.refreshToken) return;

  if (pending?.refreshToken === tokens.refreshToken) return pending.result;
  const result = refresh(tokens, timeoutMs);
  pending = { refreshToken: tokens.refreshToken, result };
  try {
    return await result;
  } finally {
    if (pending?.result === result) pending = undefined;
  }
}

/** Explicit sign-in from a widget action. Opens the normal Google authorization view. */
export async function signInFromWidget() {
  const tokens = await google.client.getTokens();
  // OAuthService reuses access tokens that have no refresh token, even when they have expired.
  if (tokens?.accessToken && tokens.isExpired() && !tokens.refreshToken) await google.client.removeTokens();
  await google.authorize();
}

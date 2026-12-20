import type { OAuth } from "@raycast/api";

import { todoist } from "./withTodoistApi";

function validToken(tokens?: OAuth.TokenSet) {
  return tokens && (tokens.expiresIn === undefined || !tokens.isExpired()) ? tokens.accessToken : undefined;
}

// OAuthService.authorize() can open the consent screen if refresh fails. Only Sign In may do that.
async function refresh(tokens: OAuth.TokenSet) {
  const response = await fetch(todoist.refreshTokenUrl ?? todoist.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: todoist.clientId,
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    }),
    signal: AbortSignal.timeout(10000),
  });
  const updated = response.ok ? todoist.tokenRefreshResponseParser(await response.json()) : undefined;
  // A command may have refreshed, signed out, or switched accounts while the request was in flight.
  const current = await todoist.client.getTokens();
  if (current?.accessToken !== tokens.accessToken || current.refreshToken !== tokens.refreshToken) {
    return validToken(current);
  }
  // Only a rejected grant needs sign-in. Let the widget retry timeouts, rate limits and outages.
  if ([400, 401, 403].includes(response.status)) return;
  if (!updated?.access_token) throw new Error("Could not refresh Todoist credentials.");
  // Todoist rotates refresh tokens. Never write the consumed token back on a duplicate response.
  await todoist.client.setTokens(updated);
  return updated.access_token;
}

let pending: { refreshToken: string; result: Promise<string | undefined> } | undefined;

export async function currentToken() {
  if (todoist.personalAccessToken) return todoist.personalAccessToken;
  const tokens = await todoist.client.getTokens();
  const token = validToken(tokens);
  if (token || !tokens?.refreshToken) return token;

  if (pending?.refreshToken === tokens.refreshToken) return pending.result;
  const result = refresh(tokens);
  pending = { refreshToken: tokens.refreshToken, result };
  try {
    return await result;
  } finally {
    if (pending?.result === result) pending = undefined;
  }
}

import type { OAuth } from "@raycast/api";

import { todoist } from "./withTodoistApi";

function validToken(tokens?: OAuth.TokenSet) {
  return tokens && (tokens.expiresIn === undefined || !tokens.isExpired()) ? tokens.accessToken : undefined;
}

// OAuthService.authorize() can open the consent screen if refresh fails. Only Sign In may do that.
async function refresh(tokens: OAuth.TokenSet) {
  try {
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
    if (!updated?.access_token) return;
    // Todoist rotates refresh tokens. Never write the consumed token back on a duplicate response.
    await todoist.client.setTokens(updated);
    return updated.access_token;
  } catch {
    return undefined;
  }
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

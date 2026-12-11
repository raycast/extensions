import { OAuth } from "@raycast/api";
import { clearSnapshotCache } from "./cache";
import { OAUTH_AUTHORIZE_URL, OAUTH_CLIENT_ID, OAUTH_SCOPE, OAUTH_TOKEN_URL, isOAuthConfigured } from "./config";

const TOKEN_TIMEOUT_MS = 8_000;

const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Little Monk",
  providerIcon: "icon.png",
  description:
    "Connect your Little Monk Pro account to view your day, deep work timer, daily stones, and saved quotes.",
});

async function exchangeToken(params: URLSearchParams): Promise<OAuth.TokenResponse> {
  const response = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: params,
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const status = response.status;
    throw new OAuthExchangeError(status, body || response.statusText);
  }

  return (await response.json()) as OAuth.TokenResponse;
}

export class OAuthExchangeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "OAuthExchangeError";
  }
}

async function refreshTokens(refreshToken: string): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams();
  params.set("client_id", OAUTH_CLIENT_ID);
  params.set("grant_type", "refresh_token");
  params.set("refresh_token", refreshToken);

  const response = await exchangeToken(params);
  if (!response.refresh_token) {
    response.refresh_token = refreshToken;
  }
  return response;
}

/**
 * Reads and silently refreshes the stored access token. Safe to call during background widget runs
 * because it never opens interactive authorization UI.
 */
export async function getStoredAccessToken(): Promise<string | null> {
  const tokenSet = await oauthClient.getTokens();
  if (!tokenSet?.accessToken) return null;

  if (!tokenSet.isExpired()) {
    return tokenSet.accessToken;
  }

  if (!tokenSet.refreshToken || !isOAuthConfigured()) {
    return null;
  }

  try {
    const refreshed = await refreshTokens(tokenSet.refreshToken);
    await oauthClient.setTokens(refreshed);
    return refreshed.access_token;
  } catch (error) {
    if (error instanceof OAuthExchangeError && (error.status === 400 || error.status === 401)) {
      await oauthClient.removeTokens();
      clearSnapshotCache();
      return null;
    }
    throw error;
  }
}

/**
 * Starts interactive OAuth 2.1 PKCE sign-in. Must only be called from an explicit user action
 * (never during an automatic widget load). Clears any cached snapshot from a previous account.
 */
export async function signIn(): Promise<string> {
  if (!isOAuthConfigured()) {
    throw new Error("Little Monk OAuth Client ID is not configured.");
  }

  const authRequest = await oauthClient.authorizationRequest({
    endpoint: OAUTH_AUTHORIZE_URL,
    clientId: OAUTH_CLIENT_ID,
    scope: OAUTH_SCOPE,
  });

  const { authorizationCode } = await oauthClient.authorize(authRequest);

  const params = new URLSearchParams();
  params.set("client_id", OAUTH_CLIENT_ID);
  params.set("grant_type", "authorization_code");
  params.set("code", authorizationCode);
  params.set("code_verifier", authRequest.codeVerifier);
  params.set("redirect_uri", authRequest.redirectURI);

  const tokenResponse = await exchangeToken(params);
  await oauthClient.setTokens(tokenResponse);
  clearSnapshotCache();
  return tokenResponse.access_token;
}

export async function clearStoredTokens(): Promise<void> {
  await oauthClient.removeTokens();
  clearSnapshotCache();
}

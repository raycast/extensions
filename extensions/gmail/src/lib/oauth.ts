import { OAuth, getPreferenceValues } from "@raycast/api";
import fetch from "cross-fetch";

// Create an OAuth client ID via https://console.developers.google.com/apis/credentials
// As application type choose "iOS" (required for PKCE)
// As Bundle ID enter: com.raycast

export class MissingOAuthClientIdError extends Error {
  constructor() {
    super("OAuth Client ID is required. Please configure your Google OAuth Client ID in extension preferences.");
    this.name = "MissingOAuthClientIdError";
  }
}

export function OAuthClientId(): string {
  const prefs = getPreferenceValues<{ clientid?: string }>();
  return typeof prefs.clientid === "string" ? prefs.clientid.trim() : "";
}

export function requireOAuthClientId(): string {
  const clientId = OAuthClientId();
  if (!clientId) {
    throw new MissingOAuthClientIdError();
  }
  return clientId;
}

export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.AppURI,
  providerName: "Google",
  providerIcon: "google-logo.png",
  providerId: "google",
  description: "Connect your Google account",
});

export async function authorize(): Promise<void> {
  const clientId = requireOAuthClientId();
  const tokenSet = await client.getTokens();
  if (tokenSet?.accessToken) {
    if (tokenSet.refreshToken && tokenSet.isExpired()) {
      try {
        const newTokens = await refreshTokens(tokenSet.refreshToken, clientId);
        await client.setTokens(newTokens);
      } catch (error) {
        if (error instanceof MissingOAuthClientIdError) {
          throw error;
        }
        // refresh failed, remove tokens to force re-login from user
        await client.removeTokens();
      }
    }
    return;
  }

  const authRequest = await client.authorizationRequest({
    endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    clientId,
    scope:
      "https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.labels https://www.googleapis.com/auth/gmail.modify",
  });
  const { authorizationCode } = await client.authorize(authRequest);
  await client.setTokens(await fetchTokens(authRequest, authorizationCode, clientId));
}

async function fetchTokens(
  authRequest: OAuth.AuthorizationRequest,
  authCode: string,
  clientId = requireOAuthClientId(),
): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("code", authCode);
  params.append("code_verifier", authRequest.codeVerifier);
  params.append("grant_type", "authorization_code");
  params.append("redirect_uri", authRequest.redirectURI);

  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: params });
  if (!response.ok) {
    console.error("fetch tokens error:", await response.text());
    throw new Error(response.statusText);
  }
  return (await response.json()) as OAuth.TokenResponse;
}

async function refreshTokens(refreshToken: string, clientId = requireOAuthClientId()): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("refresh_token", refreshToken);
  params.append("grant_type", "refresh_token");

  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: params });
  if (!response.ok) {
    let ed = "";
    try {
      const rt = await response.json();
      ed = rt.error_description || (await response.text());
    } catch {
      ed = await response.text();
    }
    console.error("refresh tokens error:", ed);
    throw new Error(`${response.statusText}: ${ed}`);
  }
  const tokenResponse = (await response.json()) as OAuth.TokenResponse;
  tokenResponse.refresh_token = tokenResponse.refresh_token ?? refreshToken;
  return tokenResponse;
}

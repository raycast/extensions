import { getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";

const AUTH_SERVER = "https://auth.apollographql.com/oauth2";
const SCOPE = "openid profile email";
const CLIENT_ID_KEY = "oauth-client-id";
// The fixed redirect URI for OAuth.RedirectMethod.Web.
const REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";

export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Apollo GraphOS",
  providerIcon: "extension-icon.png",
  providerId: "graphos",
  description: "Sign in with GraphOS to search your graphs.",
  revocationEndpoint: `${AUTH_SERVER}/revoke`,
});

export const personalApiKey = getPreferenceValues<Preferences>().apiKey?.trim() || undefined;

// GraphOS sign-in doesn't support Client ID Metadata Documents, so each install registers its own client.
async function getClientId(): Promise<string> {
  const stored = await LocalStorage.getItem<string>(CLIENT_ID_KEY);
  if (stored) {
    return stored;
  }

  const response = await fetch(`${AUTH_SERVER}/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      client_name: "Apollo GraphOS for Raycast",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!response.ok) {
    throw new Error(`GraphOS couldn't register Raycast (${response.status}).`);
  }

  const { client_id } = (await response.json()) as { client_id: string };
  await LocalStorage.setItem(CLIENT_ID_KEY, client_id);
  return client_id;
}

class TokenRejectedError extends Error {}

async function requestTokens(params: Record<string, string>): Promise<OAuth.TokenResponse> {
  const response = await fetch(`${AUTH_SERVER}/token`, { method: "POST", body: new URLSearchParams(params) });
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) {
      throw new TokenRejectedError("GraphOS rejected the sign-in. Please try again.");
    }
    throw new Error(`GraphOS sign-in failed (${response.status}).`);
  }
  return (await response.json()) as OAuth.TokenResponse;
}

async function refresh(refreshToken: string, clientId: string): Promise<string | undefined> {
  try {
    const response = await requestTokens({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    });
    await client.setTokens({ ...response, refresh_token: response.refresh_token ?? refreshToken });
    return response.access_token;
  } catch (error) {
    if (!(error instanceof TokenRejectedError)) {
      throw error;
    }
    await client.removeTokens();
    return undefined;
  }
}

export class SignInCancelledError extends Error {}

export const SIGN_IN_REQUIRED = "Open Explore Graphs in Raycast to sign in with GraphOS, then try again.";

let refreshing: Promise<string | undefined> | undefined;

export async function authorize(interactive = true): Promise<string> {
  const tokens = await client.getTokens();
  if (tokens?.accessToken && !tokens.isExpired()) {
    return tokens.accessToken;
  }

  if (tokens?.refreshToken) {
    const registeredId = await LocalStorage.getItem<string>(CLIENT_ID_KEY);
    if (registeredId) {
      refreshing ??= refresh(tokens.refreshToken, registeredId).finally(() => {
        refreshing = undefined;
      });
      const accessToken = await refreshing;
      if (accessToken) return accessToken;
    }
  }

  if (!interactive) throw new Error(SIGN_IN_REQUIRED);

  const clientId = await getClientId();
  const request = await client.authorizationRequest({ endpoint: `${AUTH_SERVER}/authorize`, clientId, scope: SCOPE });
  const { authorizationCode } = await client.authorize(request).catch((error: unknown) => {
    if (error instanceof Error && (error.name === "AbortError" || /cancel|access_denied/i.test(error.message))) {
      throw new SignInCancelledError("Sign-in cancelled");
    }
    throw error;
  });
  const response = await requestTokens({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
    client_id: clientId,
  });
  await client.setTokens(response);
  return response.access_token;
}

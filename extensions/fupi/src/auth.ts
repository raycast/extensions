import { getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";

/**
 * Sign-in with a Fupi account, through Fupi's OAuth 2.1 server (Supabase Auth),
 * the same one Claude uses to connect. Each install registers itself as a
 * public client the first time someone signs in (dynamic client registration),
 * so there is no shared client id to ship or keep in step.
 *
 * An API key in the preferences, when set, is used instead and skips sign-in.
 */

// Fupi's own address for its sign-in service, so the sign-in page shows
// auth.fupi.to. It serves the same Supabase project, so clients registered and
// tokens issued before the switch keep working.
const AUTH_SERVER = "https://auth.fupi.to/auth/v1";
const REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";
const CLIENT_KEY = "oauth-client-id";
const SCOPE = "email";

export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Fupi",
  providerIcon: "fupi-icon.png",
  description: "Sign in to your Fupi account to shorten and manage links.",
});

async function clientId(): Promise<string> {
  const saved = await LocalStorage.getItem<string>(CLIENT_KEY);
  if (saved) return saved;

  const res = await fetch(`${AUTH_SERVER}/oauth/clients/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Raycast",
      client_uri: "https://www.raycast.com",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  if (!res.ok)
    throw new Error(
      `Could not register with Fupi (${res.status}). Try again shortly.`,
    );
  const { client_id } = (await res.json()) as { client_id?: string };
  if (!client_id) throw new Error("Fupi did not return a client id.");
  await LocalStorage.setItem(CLIENT_KEY, client_id);
  return client_id;
}

async function tokenRequest(
  body: Record<string, string>,
): Promise<OAuth.TokenResponse> {
  const res = await fetch(`${AUTH_SERVER}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  if (!res.ok)
    throw new Error(`Fupi sign-in failed (${res.status}): ${await res.text()}`);
  return (await res.json()) as OAuth.TokenResponse;
}

async function signIn(): Promise<string> {
  const id = await clientId();
  const request = await client.authorizationRequest({
    endpoint: `${AUTH_SERVER}/oauth/authorize`,
    clientId: id,
    scope: SCOPE,
  });
  const { authorizationCode } = await client.authorize(request);
  try {
    const tokens = await tokenRequest({
      grant_type: "authorization_code",
      client_id: id,
      code: authorizationCode,
      code_verifier: request.codeVerifier,
      redirect_uri: request.redirectURI,
    });
    await client.setTokens(tokens);
    return tokens.access_token;
  } catch (e) {
    // Fupi's STATUS.md notes that a second sign-in for an app the person already
    // allowed can fail the PKCE check on Supabase's beta OAuth server. Forgetting
    // this client means the next attempt registers a fresh one, which works.
    await LocalStorage.removeItem(CLIENT_KEY);
    throw e;
  }
}

/**
 * A token that works without asking the person anything: the API key, or the
 * saved sign-in, refreshed if it has expired. Undefined when signed out.
 * Widgets use this, because they may only start sign-in from an action.
 */
export async function storedToken(): Promise<string | undefined> {
  if (apiKey) return apiKey;
  const saved = await client.getTokens();
  if (saved?.accessToken && !saved.isExpired()) return saved.accessToken;
  if (!saved?.refreshToken) return undefined;
  try {
    const tokens = await tokenRequest({
      grant_type: "refresh_token",
      client_id: await clientId(),
      refresh_token: saved.refreshToken,
    });
    // Keep the old refresh token if the server did not send a new one.
    await client.setTokens({
      ...tokens,
      refresh_token: tokens.refresh_token ?? saved.refreshToken,
    });
    return tokens.access_token;
  } catch {
    await client.removeTokens();
    return undefined;
  }
}

/** A valid access token, refreshing or signing in when needed. */
export async function authorize(): Promise<string> {
  const saved = await client.getTokens();
  if (saved?.accessToken && !saved.isExpired()) return saved.accessToken;
  return (await storedToken()) ?? signIn();
}

export async function signOut(): Promise<void> {
  await client.removeTokens();
}

const apiKey = getPreferenceValues<Preferences>().apiKey?.trim();

/** Pass to withAccessToken: the API key when one is set, otherwise sign-in. */
export const fupiAuth = {
  authorize,
  personalAccessToken: apiKey || undefined,
};

/** True when signed in with a Fupi account rather than an API key. */
export const usesSignIn = () => !apiKey;

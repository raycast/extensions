import { LocalStorage, OAuth, getPreferenceValues } from "@raycast/api";
import { getAccessToken, withAccessToken } from "@raycast/utils";
import { FlynClient } from "./flyn-api";
import {
  FlynOAuthError,
  RAYCAST_WEB_REDIRECT,
  RegisteredClient,
  SignInStore,
  buildAuthorizeUrl,
  codeExchangeBody,
  parseStoredClient,
  registerClient,
  requestTokens,
  tokenFromStore,
} from "./oauth-core";

const CLIENT_STORAGE_KEY = "flyn-oauth-client-v1";

const fetchImpl = (input: string, init?: RequestInit) => fetch(input, init);

export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Flyn",
  providerIcon: "extension-icon.png",
  providerId: "flyn",
  description: "Sign in to Flyn to shorten URLs and see your links. Works on every Flyn plan, Free included.",
});

async function getStoredClient(): Promise<RegisteredClient | null> {
  return parseStoredClient(await LocalStorage.getItem<string>(CLIENT_STORAGE_KEY));
}

async function ensureClient(redirectUri: string): Promise<RegisteredClient> {
  const stored = await getStoredClient();
  if (stored && stored.redirectUri === redirectUri) return stored;
  const registered = await registerClient(fetchImpl, redirectUri);
  await LocalStorage.setItem(CLIENT_STORAGE_KEY, JSON.stringify(registered));
  return registered;
}

async function signInInBrowser(): Promise<string> {
  // Register (or reuse) a public client for Raycast's static web redirect, then
  // let Raycast generate state + PKCE values and run the browser round trip.
  let registered = await ensureClient(RAYCAST_WEB_REDIRECT);
  const request = await oauthClient.authorizationRequest({
    endpoint: "https://www.flyn.to/oauth/authorize",
    clientId: registered.clientId,
    scope: "mcp",
  });
  if (request.redirectURI !== registered.redirectUri) {
    registered = await ensureClient(request.redirectURI);
  }
  const url = buildAuthorizeUrl({
    clientId: registered.clientId,
    redirectUri: request.redirectURI,
    state: request.state,
    codeChallenge: request.codeChallenge,
  });
  const { authorizationCode } = await oauthClient.authorize({ url });
  try {
    const tokens = await requestTokens(
      fetchImpl,
      codeExchangeBody({
        clientId: registered.clientId,
        code: authorizationCode,
        codeVerifier: request.codeVerifier,
        redirectUri: request.redirectURI,
      }),
    );
    await oauthClient.setTokens(tokens);
    return tokens.access_token;
  } catch (error) {
    if (error instanceof FlynOAuthError && error.isInvalidClient) {
      await LocalStorage.removeItem(CLIENT_STORAGE_KEY);
    }
    throw error;
  }
}

const signInStore: SignInStore = {
  getTokens: () => oauthClient.getTokens(),
  setTokens: (tokens) => oauthClient.setTokens(tokens),
  removeTokens: () => oauthClient.removeTokens(),
  getClient: getStoredClient,
  removeClient: () => LocalStorage.removeItem(CLIENT_STORAGE_KEY),
};

async function authorizeOnce(): Promise<string> {
  const stored = await tokenFromStore(fetchImpl, signInStore);
  return stored ?? signInInBrowser();
}

// Flyn rotates refresh tokens, and only one of two refreshes at the same time gets
// the new set, so concurrent callers in one command share a single refresh. Other
// commands run in their own process; tokenFromStore re-reads the stored tokens.
let inflight: Promise<string> | null = null;

export function authorize(): Promise<string> {
  if (!inflight) {
    inflight = authorizeOnce().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/**
 * Forget the browser sign-in on this Mac. The cached client registration is
 * kept, so the next sign-in reuses it instead of registering a new client.
 * This does not end the access at Flyn: that is done in Settings, Connected Apps.
 */
export async function signOut(): Promise<void> {
  await oauthClient.removeTokens();
}

function apiKeyPreference(): string | undefined {
  const { apiKey } = getPreferenceValues<{ apiKey?: string }>();
  const trimmed = apiKey?.trim();
  return trimmed ? trimmed : undefined;
}

/** Wraps a command: the API key preference when set, otherwise the Flyn browser sign-in. */
export const withFlynAuth = withAccessToken({
  authorize,
  personalAccessToken: apiKeyPreference(),
  client: oauthClient,
});

/** True when the command runs on the browser sign-in rather than an API key. */
export function usesBrowserSignIn(): boolean {
  return getAccessToken().type === "oauth";
}

/** An API client for the current command. OAuth tokens are re-checked per request, so an hour-long session keeps working. */
export function flynClient(): FlynClient {
  const { token, type } = getAccessToken();
  if (type !== "oauth") return new FlynClient(async () => token, undefined, { credential: "apiKey" });
  return new FlynClient(authorize, undefined, {
    credential: "signIn",
    // Flyn rejected the stored sign-in (for example it was disconnected in
    // Settings, Connected Apps): drop it so the retry signs in again.
    onUnauthorized: () => oauthClient.removeTokens(),
  });
}

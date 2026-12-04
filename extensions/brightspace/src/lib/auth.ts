import { OAuth } from "@raycast/api";
import { siteOrigin } from "./api";
import { preferences, proxyUrl } from "./config";

const scopes = "enrollment:own_enrollment:read dropbox:folders:read";
let inFlight: Promise<string> | undefined;
let signIn: Promise<string> | undefined;

function client(site: string, clientId: string) {
  return new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.Web,
    providerName: "Brightspace",
    providerId: `brightspace-${site}-${clientId}`,
    description: "Read your courses and assignments in Raycast",
  });
}

async function exchange(
  endpoint: string,
  body: Record<string, string>,
): Promise<OAuth.TokenResponse> {
  // The Raycast proxy accepts JSON, then sends form-encoded data to Brightspace.
  const response = await fetch(endpoint, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    redirect: "error",
  });
  if (!response.ok)
    throw new Error(
      `Brightspace sign-in failed (${response.status}). Check the institution OAuth registration and Raycast proxy configuration, then reconnect.`,
    );
  const tokens = (await response.json()) as OAuth.TokenResponse;
  if (!tokens.access_token)
    throw new Error("Brightspace did not return an access token.");
  return tokens;
}

async function authorize(interactive: boolean) {
  const prefs = preferences();
  const site = siteOrigin(prefs.siteUrl ?? "");
  if (prefs.authMode === "token") {
    if (!prefs.accessToken?.trim())
      throw new Error(
        "Add a user-authorized OAuth access token in Extension Preferences. Do not use browser cookies.",
      );
    return prefs.accessToken.trim();
  }
  const clientId = prefs.clientId?.trim();
  if (!clientId)
    throw new Error(
      "Add your institution-approved Brightspace OAuth client ID in Extension Preferences. See the README for setup.",
    );
  const oauth = client(site, clientId);
  if (!interactive) {
    const saved = await oauth.getTokens();
    if (saved?.accessToken && !saved.isExpired()) return saved.accessToken;
    if (saved?.refreshToken) {
      const refresh = proxyUrl(prefs.refreshUrl, "refresh-token");
      const tokens = await exchange(refresh, {
        client_id: clientId,
        grant_type: "refresh_token",
        refresh_token: saved.refreshToken,
      });
      tokens.refresh_token ??= saved.refreshToken;
      await oauth.setTokens(tokens);
      return tokens.access_token;
    }
    throw new Error(
      "Run Connect Brightspace to sign in before browsing your courses.",
    );
  }
  const authorization = proxyUrl(prefs.authorizationUrl, "authorize");
  const token = proxyUrl(prefs.tokenUrl, "token");
  const request = await oauth.authorizationRequest({
    endpoint: authorization,
    clientId,
    scope: scopes,
  });
  const { authorizationCode } = await oauth.authorize(request);
  const tokens = await exchange(token, {
    client_id: clientId,
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: request.redirectURI,
  });
  await oauth.setTokens(tokens);
  return tokens.access_token;
}

export function accessToken(): Promise<string> {
  if (signIn) return signIn;
  // Brightspace refresh tokens are single use. Share concurrent refresh requests.
  if (!inFlight)
    inFlight = authorize(false).finally(() => {
      inFlight = undefined;
    });
  return inFlight;
}

export function reconnect(): Promise<string> {
  // Let a running refresh finish and keep its token if the user cancels sign-in.
  return (signIn ??= Promise.resolve(inFlight)
    .catch(() => undefined)
    .then(() => authorize(true))
    .finally(() => {
      signIn = undefined;
    }));
}

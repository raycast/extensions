import { environment, LaunchType, LocalStorage, OAuth } from "@raycast/api";

/** The one address every client uses; the person picks which of their links it reaches at sign-in. */
export const MCP_URL = "https://mcp.corsair.dev/mcp";

// Raycast's web redirect is the same for every extension.
const REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";
const REGISTRATION_KEY = "corsair-oauth-registration-v1";

type Registration = {
  clientId: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
  userinfoEndpoint?: string;
  resource: string;
};

export class SignInRequiredError extends Error {
  constructor(message = "Sign in to Corsair to continue.") {
    super(message);
    this.name = "SignInRequiredError";
  }
}

class OAuthRequestError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

// RFC 6749 §5.2 codes that mean the sign-in is over, not that the server is busy.
const SESSION_ENDED = new Set(["invalid_grant", "invalid_client", "unauthorized_client"]);

// Its own provider id: Raycast AI keeps a separate sign-in for the MCP server in package.json.
export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Corsair",
  providerIcon: "extension-icon.png",
  providerId: "corsair-commands",
  description: "Sign in to Corsair to search and work in the apps you connected.",
});

async function getJson(url: string | URL): Promise<Record<string, unknown>> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Corsair didn't answer ${url} (${res.status}).`);
  return (await res.json()) as Record<string, unknown>;
}

const str = (v: unknown) => (typeof v === "string" && v.length > 0 ? v : undefined);

// RFC 9728 then RFC 8414: the MCP server names its authorization server, which lists its endpoints.
async function discover() {
  const mcp = new URL(MCP_URL);
  const prm = await getJson(new URL(`/.well-known/oauth-protected-resource${mcp.pathname}`, mcp.origin));
  const issuer = Array.isArray(prm.authorization_servers) ? str(prm.authorization_servers[0]) : undefined;
  if (!issuer) throw new Error("Corsair's MCP server didn't name its sign-in server.");
  const iss = new URL(issuer);
  const path = iss.pathname === "/" ? "" : iss.pathname;
  const as = await getJson(new URL(`/.well-known/oauth-authorization-server${path}`, iss.origin));
  const authorizationEndpoint = str(as.authorization_endpoint);
  const tokenEndpoint = str(as.token_endpoint);
  const registrationEndpoint = str(as.registration_endpoint);
  if (!authorizationEndpoint || !tokenEndpoint || !registrationEndpoint) {
    throw new Error("Corsair's sign-in server is missing an endpoint.");
  }
  return {
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint,
    revocationEndpoint: str(as.revocation_endpoint),
    userinfoEndpoint: str(as.userinfo_endpoint),
    resource: str(prm.resource) ?? MCP_URL,
  };
}

async function register(): Promise<Registration> {
  const { registrationEndpoint, ...endpoints } = await discover();
  const res = await fetch(registrationEndpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: "Raycast",
      redirect_uris: [REDIRECT_URI],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const clientId = str(body.client_id);
  if (!res.ok || !clientId) {
    throw new Error(str(body.error_description) ?? `Corsair refused to register Raycast (${res.status}).`);
  }
  const registration = { clientId, ...endpoints };
  await LocalStorage.setItem(REGISTRATION_KEY, JSON.stringify(registration));
  return registration;
}

async function registration(): Promise<Registration> {
  const saved = await LocalStorage.getItem<string>(REGISTRATION_KEY);
  if (saved) {
    try {
      return JSON.parse(saved) as Registration;
    } catch {
      // Unreadable: register again below.
    }
  }
  return register();
}

async function tokenRequest(reg: Registration, form: Record<string, string>): Promise<OAuth.TokenResponse> {
  const res = await fetch(reg.tokenEndpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ client_id: reg.clientId, ...form }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const accessToken = str(body.access_token);
  if (!res.ok || !accessToken) {
    throw new OAuthRequestError(
      str(body.error_description) ?? `Corsair sign-in failed (${res.status}).`,
      str(body.error),
    );
  }
  return {
    access_token: accessToken,
    refresh_token: str(body.refresh_token) ?? form.refresh_token,
    expires_in: typeof body.expires_in === "number" ? body.expires_in : undefined,
    scope: str(body.scope),
    id_token: str(body.id_token),
  };
}

async function signIn(reg: Registration): Promise<string> {
  if (environment.launchType === LaunchType.Background) {
    throw new SignInRequiredError("Open any Corsair command to sign in.");
  }
  const request = await oauthClient.authorizationRequest({
    endpoint: reg.authorizationEndpoint,
    clientId: reg.clientId,
    scope: "openid email",
    extraParameters: { resource: reg.resource },
  });
  const { authorizationCode } = await oauthClient.authorize(request);
  try {
    const tokens = await tokenRequest(reg, {
      grant_type: "authorization_code",
      code: authorizationCode,
      code_verifier: request.codeVerifier,
      redirect_uri: request.redirectURI,
      resource: reg.resource,
    });
    await oauthClient.setTokens(tokens);
    return tokens.access_token;
  } catch (err) {
    // A registration Corsair no longer knows: the next sign-in registers again.
    if (err instanceof OAuthRequestError && err.code === "invalid_client")
      await LocalStorage.removeItem(REGISTRATION_KEY);
    throw err;
  }
}

async function currentToken(interactive: boolean): Promise<string> {
  const tokens = await oauthClient.getTokens();
  if (tokens?.accessToken && !tokens.isExpired()) return tokens.accessToken;
  if (tokens?.refreshToken) {
    const reg = await registration();
    try {
      const fresh = await tokenRequest(reg, { grant_type: "refresh_token", refresh_token: tokens.refreshToken });
      await oauthClient.setTokens(fresh);
      return fresh.access_token;
    } catch (err) {
      // Only a refusal of the sign-in itself ends the session. A network failure, a 429 or a 5xx
      // keeps the refresh token for the next try.
      if (!(err instanceof OAuthRequestError) || !SESSION_ENDED.has(err.code ?? "")) {
        throw new Error("Corsair couldn't refresh your sign-in. Try again in a moment.", { cause: err });
      }
      await oauthClient.removeTokens();
      if (err.code === "invalid_client") await LocalStorage.removeItem(REGISTRATION_KEY);
    }
  }
  if (!interactive) throw new SignInRequiredError();
  return signIn(await registration());
}

// One refresh at a time: Corsair rotates refresh tokens, so two parallel refreshes would race.
let inflight: Promise<string> | undefined;

/** A valid access token, refreshing or signing in when needed. */
export function authorize(): Promise<string> {
  inflight ??= currentToken(true).finally(() => {
    inflight = undefined;
  });
  return inflight;
}

/** A valid access token without opening a sign-in, for menu-bar and background runs. */
export function authorizeSilently(): Promise<string> {
  return currentToken(false);
}

/** Drops the current access token so the next call refreshes it (after a 401). */
export async function expireAccessToken() {
  const tokens = await oauthClient.getTokens();
  if (!tokens) return;
  if (!tokens.refreshToken) {
    await oauthClient.removeTokens();
    return;
  }
  await oauthClient.setTokens({ access_token: "expired", refresh_token: tokens.refreshToken, expires_in: 0 });
}

export async function signOut() {
  const tokens = await oauthClient.getTokens();
  const saved = await LocalStorage.getItem<string>(REGISTRATION_KEY);
  if (tokens?.refreshToken && saved) {
    const reg = JSON.parse(saved) as Registration;
    if (reg.revocationEndpoint) {
      // RFC 7009 always answers 200; a failure here still signs out locally.
      await fetch(reg.revocationEndpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tokens.refreshToken, client_id: reg.clientId }),
      }).catch(() => undefined);
    }
  }
  await oauthClient.removeTokens();
}

export type Profile = { name?: string; email?: string };

/** Who the commands are signed in as, from the sign-in server's OpenID userinfo. */
export async function whoAmI(): Promise<Profile> {
  const token = await authorize();
  const reg = await registration();
  const endpoint = reg.userinfoEndpoint ?? new URL("/api/mcp-auth/userinfo", reg.tokenEndpoint).toString();
  const res = await fetch(endpoint, { headers: { authorization: `Bearer ${token}`, accept: "application/json" } });
  if (!res.ok) throw new Error(`Corsair didn't say who you are (${res.status}).`);
  const body = (await res.json()) as Record<string, unknown>;
  return { name: str(body.name), email: str(body.email) };
}

export const corsairAuth = { client: oauthClient, authorize };

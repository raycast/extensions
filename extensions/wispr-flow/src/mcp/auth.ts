import { LocalStorage, OAuth } from "@raycast/api";

/**
 * OAuth sign-in for the Wispr Flow MCP server.
 *
 * Wispr Flow publishes a remote MCP server that uses OAuth 2.1 with PKCE and
 * dynamic client registration. There is no API key. This file registers
 * Raycast as an OAuth client once, then signs the user in through the browser
 * and stores the tokens with Raycast's encrypted OAuth storage.
 */

export const MCP_URL = "https://api.wisprflow.ai/connect/mcp";

const RESOURCE_METADATA_URL =
  "https://api.wisprflow.ai/.well-known/oauth-protected-resource";
const FALLBACK_AUTH_SERVER = "https://mcp-auth.wisprflow.com";
const SCOPE = "openid offline_access";
const REGISTRATION_KEY = "wispr-mcp-oauth-registration";
const DEFAULT_REDIRECT_URI = "https://raycast.com/redirect/extension";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Wispr Flow",
  providerIcon: "icon.png",
  providerId: "wispr-flow-mcp",
  description:
    "Connect your Wispr Flow account so Raycast can read your meetings, transcripts, notes and calendar context.",
});

interface AuthServerMetadata {
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
}

interface Registration {
  clientId: string;
  redirectUri: string;
  registeredWith: string;
}

interface TokenEndpointResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
}

export class AuthError extends Error {
  /** True when the server rejected the saved sign-in, so the user must sign in again. */
  readonly rejected: boolean;

  constructor(message: string, rejected = false) {
    super(message);
    this.name = "AuthError";
    this.rejected = rejected;
  }
}

let metadataPromise: Promise<AuthServerMetadata> | undefined;

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new AuthError(
      `Request to ${url} failed with HTTP ${response.status}`,
    );
  }
  return (await response.json()) as T;
}

async function discoverMetadata(): Promise<AuthServerMetadata> {
  let issuer = FALLBACK_AUTH_SERVER;
  try {
    const resource = await fetchJson<{ authorization_servers?: string[] }>(
      RESOURCE_METADATA_URL,
    );
    issuer = resource.authorization_servers?.[0] ?? issuer;
  } catch {
    // Use the known issuer when discovery fails.
  }
  const base = issuer.replace(/\/$/, "");
  try {
    const metadata = await fetchJson<Partial<AuthServerMetadata>>(
      `${base}/.well-known/oauth-authorization-server`,
    );
    if (
      metadata.authorization_endpoint &&
      metadata.token_endpoint &&
      metadata.registration_endpoint
    ) {
      return metadata as AuthServerMetadata;
    }
  } catch {
    // Fall through to the conventional endpoints.
  }
  return {
    authorization_endpoint: `${base}/oauth2/authorize`,
    token_endpoint: `${base}/oauth2/token`,
    registration_endpoint: `${base}/oauth2/register`,
  };
}

function getMetadata(): Promise<AuthServerMetadata> {
  metadataPromise ??= discoverMetadata().catch((error) => {
    metadataPromise = undefined;
    throw error;
  });
  return metadataPromise;
}

async function loadRegistration(
  metadata: AuthServerMetadata,
): Promise<Registration | undefined> {
  const stored = await LocalStorage.getItem<string>(REGISTRATION_KEY);
  if (!stored) return undefined;
  try {
    const registration = JSON.parse(stored) as Registration;
    return registration.registeredWith === metadata.registration_endpoint
      ? registration
      : undefined;
  } catch {
    return undefined;
  }
}

async function register(
  metadata: AuthServerMetadata,
  redirectUri: string,
): Promise<Registration> {
  const response = await fetch(metadata.registration_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: "Raycast - Wispr Flow extension",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPE,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new AuthError(
      `Wispr Flow did not accept the sign-in registration (HTTP ${response.status}).`,
    );
  }
  const body = (await response.json()) as { client_id?: string };
  if (!body.client_id) {
    throw new AuthError(
      "Wispr Flow returned no client id during registration.",
    );
  }
  const registration: Registration = {
    clientId: body.client_id,
    redirectUri,
    registeredWith: metadata.registration_endpoint,
  };
  await LocalStorage.setItem(REGISTRATION_KEY, JSON.stringify(registration));
  return registration;
}

async function postToken(
  metadata: AuthServerMetadata,
  params: Record<string, string>,
): Promise<TokenEndpointResponse> {
  const response = await fetch(metadata.token_endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    if (/invalid_client/.test(text)) {
      await LocalStorage.removeItem(REGISTRATION_KEY);
    }
    // A 400 or 401 means the server refused the grant. Other codes are temporary.
    const refused = response.status === 400 || response.status === 401;
    throw new AuthError(
      `Wispr Flow sign-in failed (HTTP ${response.status}): ${text.slice(0, 300)}`,
      refused,
    );
  }
  return JSON.parse(text) as TokenEndpointResponse;
}

async function signInInteractively(): Promise<string> {
  const metadata = await getMetadata();
  let registration =
    (await loadRegistration(metadata)) ??
    (await register(metadata, DEFAULT_REDIRECT_URI));

  const buildRequest = (clientId: string) =>
    client.authorizationRequest({
      endpoint: metadata.authorization_endpoint,
      clientId,
      scope: SCOPE,
      extraParameters: { resource: MCP_URL },
    });

  let request = await buildRequest(registration.clientId);
  if (request.redirectURI !== registration.redirectUri) {
    registration = await register(metadata, request.redirectURI);
    request = await buildRequest(registration.clientId);
  }

  const { authorizationCode } = await client.authorize(request);
  const tokens = await postToken(metadata, {
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
    client_id: registration.clientId,
    resource: MCP_URL,
  });
  await client.setTokens({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresIn: tokens.expires_in,
    scope: tokens.scope,
  });
  return tokens.access_token;
}

async function refreshTokens(refreshToken: string): Promise<string> {
  const metadata = await getMetadata();
  const registration = await loadRegistration(metadata);
  if (!registration) {
    throw new AuthError("No stored sign-in registration.", true);
  }
  const tokens = await postToken(metadata, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: registration.clientId,
    resource: MCP_URL,
  });
  await client.setTokens({
    accessToken: tokens.access_token,
    // Some servers rotate refresh tokens. Keep the old one when none comes back.
    refreshToken: tokens.refresh_token ?? refreshToken,
    idToken: tokens.id_token,
    expiresIn: tokens.expires_in,
    scope: tokens.scope,
  });
  return tokens.access_token;
}

async function resolveAccessToken(forceRefresh: boolean): Promise<string> {
  const tokens = await client.getTokens();
  if (tokens?.accessToken && !forceRefresh && !tokens.isExpired()) {
    return tokens.accessToken;
  }
  if (tokens?.refreshToken) {
    try {
      return await refreshTokens(tokens.refreshToken);
    } catch (error) {
      // Keep the saved tokens after a timeout, a lost connection or a server
      // error. Only a refusal from the server ends the session.
      if (!(error instanceof AuthError) || !error.rejected) throw error;
      await client.removeTokens();
    }
  }
  return signInInteractively();
}

let inflight: Promise<string> | undefined;

/**
 * Returns a valid access token. Refreshes it when it has expired and opens the
 * browser sign-in when no usable session exists. Parallel callers share one
 * request so a rotating refresh token is never used twice.
 */
export function getAccessToken(
  options: { forceRefresh?: boolean } = {},
): Promise<string> {
  inflight ??= resolveAccessToken(options.forceRefresh ?? false).finally(() => {
    inflight = undefined;
  });
  return inflight;
}

export async function isSignedIn(): Promise<boolean> {
  const tokens = await client.getTokens();
  return Boolean(tokens?.accessToken || tokens?.refreshToken);
}

/** Removes the stored tokens. The next request asks the user to sign in again. */
export async function signOut(): Promise<void> {
  await client.removeTokens();
}

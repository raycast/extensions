/**
 * Flyn sign-in (OAuth 2.1 authorization code + PKCE) helpers. Pure: no Raycast
 * imports, fetch is injectable, so every request shape is unit tested offline.
 *
 * Flyn's authorization server (https://www.flyn.to/.well-known/oauth-authorization-server)
 * supports public clients with PKCE S256, open Dynamic Client Registration
 * (RFC 7591) and rotating refresh tokens. It accepts any https redirect URI at
 * registration and then matches it exactly, so the extension registers itself
 * once per install with Raycast's static web redirect and caches the client_id.
 * Its tokens work on every Flyn plan, Free included.
 */

import type { FetchLike } from "./flyn-api";

export const OAUTH_ISSUER = "https://www.flyn.to";
export const AUTHORIZE_ENDPOINT = `${OAUTH_ISSUER}/oauth/authorize`;
export const TOKEN_ENDPOINT = `${OAUTH_ISSUER}/oauth/token`;
export const REGISTRATION_ENDPOINT = `${OAUTH_ISSUER}/oauth/register`;
/** Flyn offers a single scope today. */
export const OAUTH_SCOPE = "mcp";
/** Shown on the Flyn consent screen and under Settings, Connected Apps. */
export const OAUTH_CLIENT_NAME = "Flyn for Raycast";
/** Raycast's static redirect for OAuth.RedirectMethod.Web (same for every extension). */
export const RAYCAST_WEB_REDIRECT = "https://raycast.com/redirect?packageName=Extension";

export interface RegisteredClient {
  clientId: string;
  redirectUri: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
}

/** An OAuth error from Flyn's register or token endpoint. */
export class FlynOAuthError extends Error {
  readonly status: number;
  readonly error: string;

  constructor(status: number, error: string, description?: string) {
    super(description || error || `Flyn sign-in failed (HTTP ${status}).`);
    this.name = "FlynOAuthError";
    this.status = status;
    this.error = error;
  }

  /** The cached client registration is unknown to Flyn: register again. */
  get isInvalidClient(): boolean {
    return this.error === "invalid_client";
  }

  /** The refresh token is dead (expired, revoked, rotated away): sign in again. */
  get isInvalidGrant(): boolean {
    return this.error === "invalid_grant";
  }

  /** Flyn could not finish, or another command is refreshing the same sign-in right now. */
  get isUnavailable(): boolean {
    return this.error === "temporarily_unavailable";
  }
}

export function registrationBody(redirectUri: string) {
  return {
    client_name: OAUTH_CLIENT_NAME,
    redirect_uris: [redirectUri],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope: OAUTH_SCOPE,
  };
}

/** POST /oauth/register. Returns a public client (no secret). */
export async function registerClient(fetchImpl: FetchLike, redirectUri: string): Promise<RegisteredClient> {
  const res = await post(
    fetchImpl,
    REGISTRATION_ENDPOINT,
    JSON.stringify(registrationBody(redirectUri)),
    "application/json",
  );
  const data = await readJson(res);
  if (!res.ok || typeof data.client_id !== "string" || !data.client_id) {
    throw oauthError(res.status, data, "Flyn could not register Raycast as a sign-in client.");
  }
  return { clientId: data.client_id, redirectUri };
}

export interface AuthorizeUrlParams {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}

/** The consent page URL. Every parameter Flyn's /oauth/authorize validates is set explicitly. */
export function buildAuthorizeUrl(p: AuthorizeUrlParams): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    scope: OAUTH_SCOPE,
    state: p.state,
    code_challenge: p.codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTHORIZE_ENDPOINT}?${params.toString()}`;
}

export function codeExchangeBody(p: {
  clientId: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): URLSearchParams {
  return new URLSearchParams({
    grant_type: "authorization_code",
    client_id: p.clientId,
    code: p.code,
    code_verifier: p.codeVerifier,
    redirect_uri: p.redirectUri,
  });
}

export function refreshBody(p: { clientId: string; refreshToken: string }): URLSearchParams {
  return new URLSearchParams({
    grant_type: "refresh_token",
    client_id: p.clientId,
    refresh_token: p.refreshToken,
  });
}

/** POST /oauth/token (form encoded, as the spec requires). */
export async function requestTokens(fetchImpl: FetchLike, body: URLSearchParams): Promise<TokenResponse> {
  const res = await post(fetchImpl, TOKEN_ENDPOINT, body.toString(), "application/x-www-form-urlencoded");
  const data = await readJson(res);
  if (!res.ok || typeof data.access_token !== "string" || !data.access_token) {
    throw oauthError(res.status, data, "Flyn sign-in failed.");
  }
  return {
    access_token: data.access_token,
    refresh_token: typeof data.refresh_token === "string" ? data.refresh_token : undefined,
    expires_in: typeof data.expires_in === "number" ? data.expires_in : undefined,
    scope: typeof data.scope === "string" ? data.scope : undefined,
    token_type: typeof data.token_type === "string" ? data.token_type : undefined,
  };
}

/** Parses a cached registration from LocalStorage; null when absent or malformed. */
export function parseStoredClient(raw: unknown): RegisteredClient | null {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<RegisteredClient>;
    if (typeof v.clientId === "string" && v.clientId && typeof v.redirectUri === "string" && v.redirectUri) {
      return { clientId: v.clientId, redirectUri: v.redirectUri };
    }
  } catch {
    // fall through
  }
  return null;
}

async function post(fetchImpl: FetchLike, url: string, body: string, contentType: string): Promise<Response> {
  try {
    return await fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": contentType, Accept: "application/json" },
      body,
    });
  } catch {
    throw new FlynOAuthError(0, "network_error", "Could not reach Flyn. Check your internet connection and try again.");
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const data = await res.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function oauthError(status: number, data: Record<string, unknown>, fallback: string): FlynOAuthError {
  const error = typeof data.error === "string" ? data.error : "server_error";
  const description = typeof data.error_description === "string" ? data.error_description : fallback;
  return new FlynOAuthError(status, error, description);
}

/** The slice of Raycast's stored OAuth token set that the refresh logic reads. */
export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  isExpired(): boolean;
}

/** Where the sign-in lives (Raycast's OAuth storage and LocalStorage in the extension, stubs in tests). */
export interface SignInStore {
  getTokens(): Promise<StoredTokens | undefined>;
  setTokens(tokens: TokenResponse): Promise<void>;
  removeTokens(): Promise<void>;
  getClient(): Promise<RegisteredClient | null>;
  removeClient(): Promise<void>;
}

/**
 * Returns a usable access token from the stored sign-in, refreshing it when it
 * has expired, or null when a fresh browser sign-in is needed.
 *
 * Flyn rotates refresh tokens, and revokes the whole sign-in when a rotated one
 * comes back after the new one was used. Each Raycast command runs in its own
 * process, so two commands can both find the same expired token: one gets the
 * new set, the other a 503. The stored tokens are therefore read again right
 * before the refresh (another command may already have stored a newer set),
 * after a 503, and after an invalid_grant before the sign-in is wiped.
 */
export async function tokenFromStore(fetchImpl: FetchLike, store: SignInStore): Promise<string | null> {
  const first = await store.getTokens();
  if (!first?.accessToken) return null;
  if (!first.isExpired()) return first.accessToken;

  const client = await store.getClient();
  // Re-read: another command may have refreshed while this one started.
  const current = await store.getTokens();
  if (!current?.accessToken) return null;
  if (!current.isExpired()) return current.accessToken;

  let refreshToken = current.refreshToken;
  let attempts = 0;
  while (refreshToken && client && attempts < 2) {
    attempts++;
    try {
      const fresh = await requestTokens(fetchImpl, refreshBody({ clientId: client.clientId, refreshToken }));
      await store.setTokens(fresh);
      return fresh.access_token;
    } catch (error) {
      if (error instanceof FlynOAuthError && error.isUnavailable) {
        const latest = await store.getTokens();
        if (latest?.accessToken && !latest.isExpired()) return latest.accessToken;
      }
      // A network failure keeps the stored sign-in. A dead refresh token or an
      // unknown client means a fresh browser sign-in.
      if (!(error instanceof FlynOAuthError) || (!error.isInvalidGrant && !error.isInvalidClient)) throw error;
      if (error.isInvalidClient) {
        await store.removeClient();
        break;
      }
      // invalid_grant: check once whether another command rotated the token meanwhile.
      const latest = await store.getTokens();
      if (!latest?.accessToken || latest.refreshToken === refreshToken) break;
      if (!latest.isExpired()) return latest.accessToken;
      refreshToken = latest.refreshToken;
    }
  }
  await store.removeTokens();
  return null;
}

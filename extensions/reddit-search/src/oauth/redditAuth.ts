import { OAuth, getPreferenceValues } from "@raycast/api";
import { redactSecrets } from "./format";

export const REDDIT_USER_AGENT = "raycast:reddit-search:v1 (by /u/ooodnakov)";
export const REDDIT_AUTHORIZE_URL = "https://www.reddit.com/api/v1/authorize";
export const REDDIT_TOKEN_URL = "https://www.reddit.com/api/v1/access_token";
export const REDDIT_REVOKE_URL = "https://www.reddit.com/api/v1/revoke_token";
export const REDDIT_REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";
export const REDDIT_OAUTH_SCOPES = "identity read mysubreddits subscribe history privatemessages vote save submit";

const TOKEN_REQUEST_TIMEOUT_MS = 20_000;

export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Reddit",
  providerIcon: "reddit_icon_512.png",
  providerId: "reddit",
  description:
    "Connect your Reddit account to browse personalized feeds, view full comment threads, vote, save, reply, and manage your inbox.",
});

const authListeners = new Set<() => void>();

export function subscribeAuthChanges(listener: () => void): () => void {
  authListeners.add(listener);
  return () => {
    authListeners.delete(listener);
  };
}

export function notifyAuthChanged(): void {
  for (const listener of authListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors.
    }
  }
}

export function createAbortError(signal?: AbortSignal): Error {
  const reason: unknown = signal?.reason;
  if (reason instanceof Error && reason.name === "AbortError") {
    return reason;
  }
  const err = new Error("Request aborted.");
  err.name = "AbortError";
  return err;
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
}

/**
 * Races a shared single-flight promise against a caller-specific AbortSignal so
 * React StrictMode double-mount cleanup never poisons another caller's refresh.
 */
export function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError(signal));

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(createAbortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/** Reads the user's configured Reddit Installed App Client ID from preferences. */
export function getConfiguredOAuthClientId(): string {
  try {
    const prefs = getPreferenceValues<Preferences>();
    return prefs.oauthClientId?.trim() || "";
  } catch {
    return "";
  }
}

/**
 * Builds the official HTTP Basic Authorization header for a Reddit "installed app":
 * `Basic base64(clientId + ":")` (no client secret).
 */
export function buildInstalledAppBasicAuth(clientId: string): string {
  return `Basic ${Buffer.from(`${clientId}:`).toString("base64")}`;
}

interface RedditTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

async function postTokenEndpoint(
  endpoint: string,
  clientId: string,
  params: URLSearchParams,
): Promise<{ status: number; ok: boolean; json: RedditTokenResponse | null; text: string }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Reddit OAuth request timed out."));
  }, TOKEN_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: buildInstalledAppBasicAuth(clientId),
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
        "User-Agent": REDDIT_USER_AGENT,
      },
      body: params.toString(),
      signal: controller.signal,
    });
    const text = await response.text();
    let json: RedditTokenResponse | null = null;
    if (text.trim()) {
      try {
        json = JSON.parse(text) as RedditTokenResponse;
      } catch {
        json = null;
      }
    }
    return { status: response.status, ok: response.ok, json, text };
  } catch (err) {
    if (timedOut) {
      throw new Error("Reddit OAuth request timed out. Please try again.");
    }
    throw new Error(redactSecrets(err instanceof Error ? err.message : String(err)));
  } finally {
    clearTimeout(timer);
  }
}

function validateTokenPayload(
  status: number,
  ok: boolean,
  json: RedditTokenResponse | null,
  actionLabel: string,
): OAuth.TokenResponse {
  if (!ok || json?.error) {
    const detail = json?.error_description || json?.error || `HTTP ${status}`;
    throw new Error(redactSecrets(`Reddit OAuth ${actionLabel} failed (${detail}).`));
  }
  if (!json || typeof json.access_token !== "string" || !json.access_token.trim()) {
    throw new Error(`Reddit OAuth ${actionLabel} returned no access token.`);
  }
  return {
    access_token: json.access_token,
    ...(typeof json.refresh_token === "string" && json.refresh_token ? { refresh_token: json.refresh_token } : {}),
    ...(typeof json.expires_in === "number" && Number.isFinite(json.expires_in) ? { expires_in: json.expires_in } : {}),
    ...(typeof json.scope === "string" && json.scope ? { scope: json.scope } : {}),
  };
}

let inFlightRefresh: Promise<string> | null = null;
let authGeneration = 0;

/**
 * Starts the official Reddit OAuth2 authorization flow using Raycast's `OAuth.PKCEClient`
 * and persists tokens strictly inside Raycast's encrypted OAuth token store.
 */
export async function authorizeWithReddit(): Promise<OAuth.TokenSet> {
  const clientId = getConfiguredOAuthClientId();
  if (!clientId) {
    throw new Error(
      "Set your Reddit OAuth Client ID in Extension Preferences first. Create a free installed app at https://www.reddit.com/prefs/apps with redirect URI https://raycast.com/redirect?packageName=Extension.",
    );
  }

  const gen = ++authGeneration;
  inFlightRefresh = null;

  const authRequest = await oauthClient.authorizationRequest({
    endpoint: REDDIT_AUTHORIZE_URL,
    clientId,
    scope: REDDIT_OAUTH_SCOPES,
    extraParameters: {
      duration: "permanent",
    },
  });

  const { authorizationCode } = await oauthClient.authorize(authRequest);

  // Reddit's official Installed App OAuth2 spec authenticates token exchange with
  // HTTP Basic `base64(clientId + ":")` and `grant_type`, `code`, `redirect_uri`
  // (Reddit does not implement PKCE `code_verifier` validation on `/api/v1/access_token`).
  const params = new URLSearchParams();
  params.set("grant_type", "authorization_code");
  params.set("code", authorizationCode);
  params.set("redirect_uri", authRequest.redirectURI);

  const { status, ok, json } = await postTokenEndpoint(REDDIT_TOKEN_URL, clientId, params);
  const tokenResponse = validateTokenPayload(status, ok, json, "token exchange");
  if (gen !== authGeneration) {
    throw new Error("Reddit sign-in was cancelled by a newer authentication change.");
  }
  await oauthClient.setTokens(tokenResponse);
  notifyAuthChanged();

  const stored = await oauthClient.getTokens();
  if (!stored) {
    throw new Error("OAuth tokens were saved but could not be read back.");
  }
  return stored;
}

/**
 * Single-flight OAuth2 token refresh isolated from caller AbortSignals for StrictMode safety.
 * Preserves the permanent refresh token if Reddit omits it from the refresh response.
 * Uses `authGeneration` so an in-flight refresh cannot re-authenticate after Sign Out.
 */
export async function refreshRedditAccessToken(signal?: AbortSignal): Promise<string> {
  if (!inFlightRefresh) {
    const gen = authGeneration;
    const p = (async (): Promise<string> => {
      const clientId = getConfiguredOAuthClientId();
      if (!clientId) {
        throw new Error("Reddit OAuth Client ID is not configured in Extension Preferences.");
      }

      const existing = await oauthClient.getTokens();
      if (!existing?.refreshToken) {
        throw new Error("Reddit session expired and has no refresh token. Sign in again via Reddit Account.");
      }

      const params = new URLSearchParams();
      params.set("grant_type", "refresh_token");
      params.set("refresh_token", existing.refreshToken);

      const { status, ok, json } = await postTokenEndpoint(REDDIT_TOKEN_URL, clientId, params);
      if (gen !== authGeneration) {
        throw new Error("Reddit sign-in state changed during token refresh.");
      }

      if (status === 400 || status === 401 || json?.error === "invalid_grant") {
        if (gen === authGeneration) {
          await oauthClient.removeTokens().catch(() => {});
          notifyAuthChanged();
        }
        throw new Error("Your Reddit authorization was revoked or expired. Sign in again via Reddit Account.");
      }

      const tokenResponse = validateTokenPayload(status, ok, json, "token refresh");
      if (gen !== authGeneration) {
        throw new Error("Reddit sign-in state changed during token refresh.");
      }
      await oauthClient.setTokens({
        ...tokenResponse,
        refresh_token: tokenResponse.refresh_token ?? existing.refreshToken,
      });
      notifyAuthChanged();
      return tokenResponse.access_token;
    })();

    const wrapped = p.finally(() => {
      if (inFlightRefresh === wrapped) {
        inFlightRefresh = null;
      }
    });
    wrapped.catch(() => {});
    inFlightRefresh = wrapped;
  }

  return raceWithAbort(inFlightRefresh, signal);
}

/**
 * Returns a valid OAuth2 access token if the user is signed in (auto-refreshing if expired),
 * or `null` when signed out so read-only commands can fall back to Reddit's public Atom RSS feed.
 */
export async function getValidAccessToken(signal?: AbortSignal): Promise<string | null> {
  const tokenSet = await oauthClient.getTokens();
  if (!tokenSet?.accessToken) {
    return null;
  }
  if (!tokenSet.isExpired()) {
    return tokenSet.accessToken;
  }
  if (tokenSet.refreshToken && getConfiguredOAuthClientId()) {
    return refreshRedditAccessToken(signal);
  }
  return null;
}

/**
 * Signs out of Reddit: invalidates any in-flight refresh via `authGeneration`,
 * best-effort revokes the token at `/api/v1/revoke_token`, and removes stored tokens
 * from Raycast's encrypted OAuth token store.
 */
export async function signOutFromReddit(): Promise<void> {
  authGeneration += 1;
  inFlightRefresh = null;

  const clientId = getConfiguredOAuthClientId();
  const existing = await oauthClient.getTokens().catch(() => undefined);

  if (clientId && existing) {
    const tokenToRevoke = existing.refreshToken || existing.accessToken;
    const hint = existing.refreshToken ? "refresh_token" : "access_token";
    if (tokenToRevoke) {
      const params = new URLSearchParams();
      params.set("token", tokenToRevoke);
      params.set("token_type_hint", hint);
      try {
        await postTokenEndpoint(REDDIT_REVOKE_URL, clientId, params);
      } catch {
        // Best-effort revocation; always clear local Raycast tokens below.
      }
    }
  }

  await oauthClient.removeTokens();
  notifyAuthChanged();
}

export interface LocalOAuthSnapshot {
  hasClientId: boolean;
  signedIn: boolean;
  hasRefreshToken: boolean;
  isExpired: boolean;
  expiresAt?: string;
  expiresInSec?: number;
  scopes: string[];
}

/** Zero-network inspection of the stored Raycast OAuth2 token set (never exposes raw tokens). */
export async function getLocalOAuthSnapshot(): Promise<LocalOAuthSnapshot> {
  const hasClientId = Boolean(getConfiguredOAuthClientId());
  const tokenSet = await oauthClient.getTokens();
  if (!tokenSet?.accessToken) {
    return {
      hasClientId,
      signedIn: false,
      hasRefreshToken: false,
      isExpired: false,
      scopes: [],
    };
  }

  let expiresAt: string | undefined;
  let expiresInSec: number | undefined;
  if (typeof tokenSet.expiresIn === "number" && Number.isFinite(tokenSet.expiresIn) && tokenSet.updatedAt) {
    const expMs = tokenSet.updatedAt.getTime() + tokenSet.expiresIn * 1000;
    expiresAt = new Date(expMs).toISOString();
    expiresInSec = Math.floor((expMs - Date.now()) / 1000);
  }

  const scopes = tokenSet.scope
    ? tokenSet.scope
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return {
    hasClientId,
    signedIn: true,
    hasRefreshToken: Boolean(tokenSet.refreshToken),
    isExpired: tokenSet.isExpired(),
    ...(expiresAt ? { expiresAt } : {}),
    ...(expiresInSec !== undefined ? { expiresInSec } : {}),
    scopes,
  };
}

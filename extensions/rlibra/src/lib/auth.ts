import { OAuth, open } from "@raycast/api";

import type { EquippedBadge } from "./api";
import { ApiError, parseEnvelope } from "./envelope";
import { requestHttp } from "./http";
import {
  OAUTH_CLIENT_ID,
  OAUTH_TOKEN_URL,
  buildAuthorizationUrl,
  createPkcePair,
  createState,
  startLoopbackServer,
} from "./oauth";
import { UI } from "./strings";

const API_BASE = "https://2libra.com/api/v1";

export interface UserAttributes {
  experience_attr?: string | number;
  diligence_attr?: string | number;
  karma_attr?: string | number;
  charm_attr?: string | number;
  craft_attr?: string | number;
  luck_attr?: string | number;
}

export interface CurrentUser {
  id: string;
  username: string;
  user_number?: string;
  display_name?: string | null;
  avatar_url?: string | null;
  level?: number;
  is_pro?: boolean;
  pro_expires_at?: string | null;
  role?: string;
  equipped_badges?: EquippedBadge[];
  show_setting?: boolean;
  created_at?: string;
  follower_count?: number;
  following_count?: number;
  post_count?: number;
  comment_count?: number;
  home_view?: number;
  user_attributes?: UserAttributes | null;
  has_readme?: boolean;
}

interface TokenPayload {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
}

export class AuthError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export class AuthExpiredError extends AuthError {
  constructor(message = UI.auth.expiredMessage) {
    super(message, 401);
    this.name = "AuthExpiredError";
  }
}

const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "2Libra",
  providerId: "2libra",
  description: UI.auth.oauthDescription,
});

let loginPromise: Promise<CurrentUser> | null = null;
let refreshPromise: Promise<string> | null = null;
let sessionClearPromise: Promise<void> | null = null;
let authSessionVersion = 0;
type AuthChangeListener = (user: CurrentUser | undefined) => void;
const authChangeListeners = new Set<AuthChangeListener>();

export function subscribeAuthChange(listener: AuthChangeListener): () => void {
  authChangeListeners.add(listener);
  return () => {
    authChangeListeners.delete(listener);
  };
}

function notifyAuthChange(user: CurrentUser | undefined): void {
  for (const listener of authChangeListeners) {
    listener(user);
  }
}

async function clearTokensAndNotify(): Promise<void> {
  await oauthClient.removeTokens();
  notifyAuthChange(undefined);
}

function clearSession(): Promise<void> {
  authSessionVersion += 1;
  refreshPromise = null;
  const pending = clearTokensAndNotify();
  const tracked = pending.finally(() => {
    if (sessionClearPromise === tracked) sessionClearPromise = null;
  });
  sessionClearPromise = tracked;
  return tracked;
}

function saveTokens(
  payload: TokenPayload,
  fallbackRefreshToken?: string,
): Promise<void> {
  return oauthClient.setTokens({
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? fallbackRefreshToken,
    expiresIn: payload.expires_in,
    scope: payload.scope,
  });
}

async function requestToken(
  params: Record<string, string>,
): Promise<TokenPayload> {
  const body = new URLSearchParams(params).toString();
  const payload = await requestHttp<TokenPayload | null>(
    OAUTH_TOKEN_URL,
    {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    },
    (response) => parseEnvelope<TokenPayload | null>(response),
  );

  if (
    !payload ||
    typeof payload.access_token !== "string" ||
    !payload.access_token
  ) {
    throw new AuthError(UI.auth.missingAccessToken);
  }
  return payload;
}

export async function getValidAccessToken(): Promise<string | undefined> {
  if (sessionClearPromise) return undefined;
  const tokens = await oauthClient.getTokens();
  if (sessionClearPromise) return undefined;
  if (!tokens?.accessToken) return undefined;
  if (!tokens.isExpired()) return tokens.accessToken;
  if (!tokens.refreshToken) {
    await clearSession();
    return undefined;
  }
  return refreshAccessToken();
}

export function getAuthSessionVersion(): number {
  return authSessionVersion;
}

export async function refreshAccessToken(): Promise<string> {
  if (sessionClearPromise) {
    throw new AuthExpiredError();
  }
  if (!refreshPromise) {
    const sessionVersion = authSessionVersion;
    const pending = doRefreshAccessToken(sessionVersion);
    const tracked = pending.finally(() => {
      if (refreshPromise === tracked) refreshPromise = null;
    });
    refreshPromise = tracked;
  }
  return refreshPromise;
}

async function doRefreshAccessToken(sessionVersion: number): Promise<string> {
  const current = await oauthClient.getTokens();
  if (sessionClearPromise || sessionVersion !== authSessionVersion) {
    throw new AuthExpiredError();
  }
  if (!current?.refreshToken) {
    if (!sessionClearPromise && sessionVersion === authSessionVersion) {
      await clearSession();
    }
    throw new AuthExpiredError();
  }

  let payload: TokenPayload;
  try {
    payload = await requestToken({
      grant_type: "refresh_token",
      refresh_token: current.refreshToken,
      client_id: OAUTH_CLIENT_ID,
    });
  } catch (error) {
    if (sessionClearPromise || sessionVersion !== authSessionVersion) {
      throw new AuthExpiredError();
    }
    if (
      error instanceof ApiError &&
      (error.status === 400 || error.status === 401)
    ) {
      await clearSession();
      throw new AuthExpiredError();
    }
    if (error instanceof Error) {
      throw new AuthError(
        error.message,
        error instanceof ApiError ? error.status : undefined,
      );
    }
    throw new AuthError(UI.auth.refreshFailed);
  }

  if (sessionClearPromise || sessionVersion !== authSessionVersion) {
    throw new AuthExpiredError();
  }
  await saveTokens(payload, current.refreshToken);
  if (sessionClearPromise || sessionVersion !== authSessionVersion) {
    const stored = await oauthClient.getTokens();
    if (stored?.accessToken === payload.access_token) {
      await oauthClient.removeTokens();
    }
    throw new AuthExpiredError();
  }
  return payload.access_token;
}

async function fetchCurrentUser(
  token: string,
  signal?: AbortSignal,
): Promise<CurrentUser> {
  const user = await requestHttp<CurrentUser | null>(
    `${API_BASE}/me`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    },
    (response) => parseEnvelope<CurrentUser | null>(response),
  );

  if (!user || typeof user.username !== "string") {
    throw new ApiError(UI.auth.unexpectedUser, 0);
  }
  return user;
}

export async function getCurrentUser(
  signal?: AbortSignal,
): Promise<CurrentUser | undefined> {
  const token = await getValidAccessToken();
  if (!token) return undefined;

  try {
    return await fetchCurrentUser(token, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      try {
        const refreshed = await refreshAccessToken();
        return await fetchCurrentUser(refreshed, signal);
      } catch (refreshError) {
        if (refreshError instanceof ApiError && refreshError.status === 401) {
          await clearSession();
          throw new AuthExpiredError();
        }
        throw refreshError;
      }
    }
    if (
      error instanceof ApiError &&
      error.status === 403 &&
      error.code === "insufficient_scope"
    ) {
      await clearSession();
      throw new AuthError(UI.auth.missingProfileScope, 403);
    }
    throw error;
  }
}

async function doLogin(): Promise<CurrentUser> {
  const sessionVersion = authSessionVersion;
  const state = createState();
  const pkce = createPkcePair();
  const loopback = await startLoopbackServer();
  const codePromise = loopback.waitForCode(state);
  codePromise.catch(() => undefined);

  try {
    const authorizeUrl = buildAuthorizationUrl({
      redirectUri: loopback.redirectUri,
      state,
      codeChallenge: pkce.challenge,
    });
    await open(authorizeUrl);

    const code = await codePromise;
    const tokens = await requestToken({
      grant_type: "authorization_code",
      code,
      redirect_uri: loopback.redirectUri,
      client_id: OAUTH_CLIENT_ID,
      code_verifier: pkce.verifier,
    });
    const me = await fetchCurrentUser(tokens.access_token);
    if (sessionClearPromise || sessionVersion !== authSessionVersion) {
      throw new AuthExpiredError();
    }
    authSessionVersion += 1;
    const loginSessionVersion = authSessionVersion;
    await saveTokens(tokens);
    if (sessionClearPromise || loginSessionVersion !== authSessionVersion) {
      const stored = await oauthClient.getTokens();
      if (stored?.accessToken === tokens.access_token) {
        await oauthClient.removeTokens();
      }
      throw new AuthExpiredError();
    }
    notifyAuthChange(me);
    return me;
  } catch (error) {
    if (error instanceof Error) throw error;
    throw new AuthError(UI.auth.loginFailed);
  } finally {
    loopback.close();
  }
}

export function login(): Promise<CurrentUser> {
  if (!loginPromise) {
    const pending = (async () => {
      while (sessionClearPromise) {
        await sessionClearPromise;
      }
      return doLogin();
    })();
    const tracked = pending.finally(() => {
      if (loginPromise === tracked) loginPromise = null;
    });
    loginPromise = tracked;
  }
  return loginPromise;
}

export function logout(): Promise<void> {
  return clearSession();
}

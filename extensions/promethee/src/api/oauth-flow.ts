import { CLIENT_STORAGE_KEY } from "./config";
import { discoverOAuth, type OAuthMetadata } from "./discovery";
import { PrometheeError, isRedirectRejection } from "./errors";
import type { FetchLike } from "./http";
import { redirectDiagnostic, registerPublicClient } from "./registration";
import { exchangeAuthorizationCode, refreshAccessToken, type TokenResponse } from "./tokens";

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  isExpired: () => boolean;
}

export interface AuthorizationRequestLike {
  redirectURI: string;
  codeVerifier: string;
  clientId: string;
}

export interface OAuthClientPort {
  getTokens(): Promise<StoredTokens | undefined>;
  setTokens(tokens: TokenResponse): Promise<void>;
  removeTokens(): Promise<void>;
  authorizationRequest(options: {
    endpoint: string;
    clientId: string;
    scope: string;
    extraParameters?: Record<string, string>;
  }): Promise<AuthorizationRequestLike>;
  authorize(request: AuthorizationRequestLike): Promise<{ authorizationCode: string }>;
}

export interface KeyValueStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface OAuthDeps {
  fetch: FetchLike;
  client: OAuthClientPort;
  store: KeyValueStore;
  preferenceClientId?: string;
  endpoint?: string;
}

interface CachedClient {
  clientId: string;
  redirectUri: string;
}

export async function ensureAccessToken(
  deps: OAuthDeps,
  options?: { interactive?: boolean; forceRefresh?: boolean }
): Promise<string> {
  const current = await deps.client.getTokens();
  if (current?.accessToken) {
    const needsRefresh = options?.forceRefresh || (Boolean(current.refreshToken) && current.isExpired());
    if (!needsRefresh) return current.accessToken;
    if (current.refreshToken) {
      try {
        return await refreshStoredToken(deps, current.refreshToken);
      } catch (error) {
        if (
          !options?.interactive ||
          !(error instanceof PrometheeError) ||
          (error.kind !== "unauthenticated" && error.kind !== "oauth")
        ) {
          if (error instanceof PrometheeError && error.kind === "unauthenticated") {
            throw new PrometheeError("unauthenticated", "Connect Promethee to continue.", { detail: error.detail });
          }
          throw error;
        }
      }
    }
  }

  if (!options?.interactive) {
    throw new PrometheeError("unauthenticated", "Connect Promethee to continue.");
  }
  return interactiveLogin(deps);
}

export async function disconnectAccount(deps: OAuthDeps): Promise<void> {
  await deps.client.removeTokens();
  await deps.store.delete(CLIENT_STORAGE_KEY);
}

async function refreshStoredToken(deps: OAuthDeps, refreshToken: string): Promise<string> {
  const metadata = await discoverOAuth(deps.fetch, deps.endpoint);
  const redirectUri = await probeRedirect(deps, metadata);
  const clientId = await resolveClientId(deps, metadata, redirectUri);
  const tokens = await refreshAccessToken(deps.fetch, {
    tokenEndpoint: metadata.tokenEndpoint,
    clientId,
    refreshToken,
    resource: metadata.resource,
  });
  await deps.client.setTokens(tokens);
  return tokens.access_token;
}

async function interactiveLogin(deps: OAuthDeps): Promise<string> {
  const metadata = await discoverOAuth(deps.fetch, deps.endpoint);
  let redirectUri = await probeRedirect(deps, metadata);
  let clientId = await resolveClientId(deps, metadata, redirectUri);
  let request = await deps.client.authorizationRequest({
    endpoint: metadata.authorizationEndpoint,
    clientId,
    scope: metadata.scope,
    extraParameters: { resource: metadata.resource },
  });

  if (request.redirectURI !== redirectUri) {
    await deps.store.delete(CLIENT_STORAGE_KEY);
    redirectUri = request.redirectURI;
    clientId = await resolveClientId(deps, metadata, redirectUri);
    request = await deps.client.authorizationRequest({
      endpoint: metadata.authorizationEndpoint,
      clientId,
      scope: metadata.scope,
      extraParameters: { resource: metadata.resource },
    });
  }

  let authorizationCode: string;
  try {
    ({ authorizationCode } = await deps.client.authorize(request));
  } catch (error) {
    throw mapAuthorizeError(error, request.redirectURI, metadata.authorizationEndpoint);
  }

  try {
    const tokens = await exchangeAuthorizationCode(deps.fetch, {
      tokenEndpoint: metadata.tokenEndpoint,
      clientId: request.clientId || clientId,
      code: authorizationCode,
      codeVerifier: request.codeVerifier,
      redirectUri: request.redirectURI,
      resource: metadata.resource,
    });
    await deps.client.setTokens(tokens);
    return tokens.access_token;
  } catch (error) {
    if (error instanceof PrometheeError && error.kind === "oauth") {
      throw new PrometheeError(error.kind, error.message, {
        status: error.status,
        detail:
          error.detail ?? redirectDiagnostic({ redirectUri: request.redirectURI, endpoint: metadata.tokenEndpoint }),
      });
    }
    throw error;
  }
}

async function probeRedirect(deps: OAuthDeps, metadata: OAuthMetadata): Promise<string> {
  const probe = await deps.client.authorizationRequest({
    endpoint: metadata.authorizationEndpoint,
    clientId: deps.preferenceClientId?.trim() || "redirect-probe",
    scope: metadata.scope,
  });
  if (!probe.redirectURI) {
    throw new PrometheeError("oauth", "Raycast did not provide an OAuth redirect URI.");
  }
  return probe.redirectURI;
}

export async function resolveClientId(deps: OAuthDeps, metadata: OAuthMetadata, redirectUri: string): Promise<string> {
  const preference = deps.preferenceClientId?.trim();
  const cached = await readCache(deps.store);
  if (cached?.redirectUri === redirectUri && cached.clientId) return cached.clientId;

  if (metadata.registrationEndpoint) {
    try {
      const registered = await registerPublicClient(deps.fetch, metadata.registrationEndpoint, redirectUri);
      await writeCache(deps.store, { clientId: registered.clientId, redirectUri });
      return registered.clientId;
    } catch (error) {
      if (preference) {
        await writeCache(deps.store, { clientId: preference, redirectUri });
        return preference;
      }
      throw error;
    }
  }

  if (preference) {
    await writeCache(deps.store, { clientId: preference, redirectUri });
    return preference;
  }

  throw new PrometheeError(
    "oauth",
    "Promethee has no dynamic registration endpoint. Set a public OAuth Client ID in preferences.",
    {
      detail: redirectDiagnostic({ redirectUri, endpoint: metadata.issuer }),
    }
  );
}

function mapAuthorizeError(error: unknown, redirectUri: string, endpoint: string): PrometheeError {
  if (error instanceof PrometheeError) return error;
  const message = error instanceof Error ? error.message : "Authorization failed.";
  if (/cancel|abort|dismiss|closed the browser/i.test(message)) {
    return new PrometheeError("cancelled", "Connection canceled.");
  }
  const detail = redirectDiagnostic({ redirectUri, endpoint, body: message });
  if (isRedirectRejection(undefined, message)) {
    return new PrometheeError("oauth", "Promethee rejected Raycast's redirect URI.", { detail });
  }
  return new PrometheeError("oauth", "Promethee could not finish signing in.", { detail });
}

async function readCache(store: KeyValueStore): Promise<CachedClient | undefined> {
  const raw = await store.get(CLIENT_STORAGE_KEY);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedClient>;
    if (typeof parsed.clientId === "string" && typeof parsed.redirectUri === "string") {
      return { clientId: parsed.clientId, redirectUri: parsed.redirectUri };
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function writeCache(store: KeyValueStore, value: CachedClient): Promise<void> {
  await store.set(CLIENT_STORAGE_KEY, JSON.stringify(value));
}

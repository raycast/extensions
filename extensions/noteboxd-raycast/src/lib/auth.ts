import { OAuth, getPreferenceValues } from '@raycast/api';
import {
  buildRefreshTokenBody,
  buildTokenExchangeBody,
  EXTENSION_RESOURCE,
  EXTENSION_SCOPES,
  normalizeBaseUrl,
  RAYCAST_CLIENT_ID,
  resolveAuthHeader,
} from './helpers';

export function isApiKeyMode(): boolean {
  return Boolean(getPreferenceValues<Preferences>().apiKey?.trim());
}

const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: 'Noteboxd',
  providerIcon: 'command-icon.png',
  description: 'Connect your Noteboxd account to search, save bottles, and log Wearing Today.',
});

export function getApiBaseUrl(): string {
  const prefs = getPreferenceValues<Preferences>();
  return normalizeBaseUrl(prefs.apiBaseUrl);
}

interface TokenEndpointResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function postTokenEndpoint(baseUrl: string, body: URLSearchParams): Promise<OAuth.TokenResponse> {
  const res = await fetch(`${baseUrl}/api/auth/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json = (await res.json().catch(() => ({}))) as TokenEndpointResponse;
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || json.error || `OAuth token request failed (${res.status})`);
  }
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expires_in: json.expires_in,
    scope: json.scope,
  };
}

export async function authorizeNoteboxd(interactive = true): Promise<{
  header: string;
  mode: 'api_key' | 'oauth';
  baseUrl: string;
}> {
  const prefs = getPreferenceValues<Preferences>();
  const baseUrl = normalizeBaseUrl(prefs.apiBaseUrl);

  const apiKeyAuth = resolveAuthHeader({ apiKey: prefs.apiKey });
  if (apiKeyAuth) {
    return { header: apiKeyAuth.header, mode: 'api_key', baseUrl };
  }

  const existing = await oauthClient.getTokens();
  if (existing?.accessToken) {
    if (existing.refreshToken && existing.isExpired()) {
      try {
        const refreshed = await postTokenEndpoint(
          baseUrl,
          buildRefreshTokenBody({ refreshToken: existing.refreshToken }),
        );
        await oauthClient.setTokens(refreshed);
        return { header: `Bearer ${refreshed.access_token}`, mode: 'oauth', baseUrl };
      } catch {
        await oauthClient.removeTokens();
      }
    } else if (!existing.isExpired()) {
      return { header: `Bearer ${existing.accessToken}`, mode: 'oauth', baseUrl };
    }
  }

  if (!interactive) {
    throw new Error('Not signed in to Noteboxd');
  }

  const authRequest = await oauthClient.authorizationRequest({
    endpoint: `${baseUrl}/api/auth/oauth2/authorize`,
    clientId: RAYCAST_CLIENT_ID,
    scope: EXTENSION_SCOPES.join(' '),
    extraParameters: {
      resource: EXTENSION_RESOURCE,
      prompt: 'consent',
    },
  });

  const { authorizationCode } = await oauthClient.authorize(authRequest);
  const tokens = await postTokenEndpoint(
    baseUrl,
    buildTokenExchangeBody({
      code: authorizationCode,
      codeVerifier: authRequest.codeVerifier,
      redirectUri: authRequest.redirectURI,
    }),
  );

  await oauthClient.setTokens(tokens);
  return { header: `Bearer ${tokens.access_token}`, mode: 'oauth', baseUrl };
}

export async function signOutNoteboxd(): Promise<void> {
  const baseUrl = getApiBaseUrl();
  const existing = await oauthClient.getTokens();
  if (existing?.accessToken) {
    await fetch(`${baseUrl}/api/auth/oauth2/revoke`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        token: existing.refreshToken ?? existing.accessToken,
        client_id: RAYCAST_CLIENT_ID,
      }).toString(),
    }).catch(() => {});
  }
  await oauthClient.removeTokens();
}

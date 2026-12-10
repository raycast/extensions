export const RAYCAST_CLIENT_ID = 'noteboxd-raycast-extension';
export const EXTENSION_RESOURCE = 'https://www.noteboxd.com/api/extension';
export const EXTENSION_SCOPES = [
  'openid',
  'profile',
  'offline_access',
  'read:cabinet',
  'write:cabinet',
  'read:wishlist',
  'write:wishlist',
  'read:collections',
  'write:collections',
  'write:wearing',
  'write:reviews',
  'write:likes',
  'write:imports',
] as const;

export const DEFAULT_NOTEBOXD_URL = 'https://www.noteboxd.com';

export function isAllowedNoteboxdBaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return (
        parsed.hostname === 'www.noteboxd.com' ||
        parsed.hostname === 'staging.noteboxd.com'
      );
    }
    if (parsed.protocol === 'http:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeBaseUrl(rawUrl: string | undefined): string {
  const candidate = (rawUrl ?? '').trim().replace(/\/$/, '');
  if (candidate && isAllowedNoteboxdBaseUrl(candidate)) {
    return candidate;
  }
  return DEFAULT_NOTEBOXD_URL;
}

export function resolveAuthHeader(params: {
  apiKey?: string | null;
  oauthAccessToken?: string | null;
}): { mode: 'api_key' | 'oauth'; token: string; header: string } | null {
  const apiKey = params.apiKey?.trim();
  if (apiKey) {
    return {
      mode: 'api_key',
      token: apiKey,
      header: `Bearer ${apiKey}`,
    };
  }
  const oauth = params.oauthAccessToken?.trim();
  if (oauth) {
    return {
      mode: 'oauth',
      token: oauth,
      header: `Bearer ${oauth}`,
    };
  }
  return null;
}

export function buildTokenExchangeBody(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId?: string;
}): URLSearchParams {
  return new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: params.clientId ?? RAYCAST_CLIENT_ID,
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
    resource: EXTENSION_RESOURCE,
  });
}

export function buildRefreshTokenBody(params: {
  refreshToken: string;
  clientId?: string;
}): URLSearchParams {
  return new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: params.clientId ?? RAYCAST_CLIENT_ID,
    refresh_token: params.refreshToken,
    resource: EXTENSION_RESOURCE,
  });
}

export function formatFragranceScore(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return '★ Unrated';
  const rounded = Math.round((score + Number.EPSILON) * 10) / 10;
  return `★ ${rounded.toFixed(1)}/10`;
}

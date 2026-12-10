import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRefreshTokenBody,
  buildTokenExchangeBody,
  DEFAULT_NOTEBOXD_URL,
  EXTENSION_RESOURCE,
  formatFragranceScore,
  isAllowedNoteboxdBaseUrl,
  normalizeBaseUrl,
  RAYCAST_CLIENT_ID,
  resolveAuthHeader,
} from './helpers';

test('allowlists only Noteboxd production, staging, and local development origins', () => {
  assert.equal(isAllowedNoteboxdBaseUrl('https://www.noteboxd.com'), true);
  assert.equal(isAllowedNoteboxdBaseUrl('https://staging.noteboxd.com'), true);
  assert.equal(isAllowedNoteboxdBaseUrl('http://localhost:3000'), true);
  assert.equal(isAllowedNoteboxdBaseUrl('https://evil.example.com'), false);
  assert.equal(normalizeBaseUrl('https://evil.example.com/'), DEFAULT_NOTEBOXD_URL);
});

test('prefers explicit personal API key over OAuth access token cleanly', () => {
  const apiKeyAuth = resolveAuthHeader({
    apiKey: '  nb_live_secret  ',
    oauthAccessToken: 'oauth_jwt',
  });
  assert.deepEqual(apiKeyAuth, {
    mode: 'api_key',
    token: 'nb_live_secret',
    header: 'Bearer nb_live_secret',
  });

  const oauthAuth = resolveAuthHeader({
    apiKey: ' ',
    oauthAccessToken: 'oauth_jwt',
  });
  assert.deepEqual(oauthAuth, {
    mode: 'oauth',
    token: 'oauth_jwt',
    header: 'Bearer oauth_jwt',
  });

  assert.equal(resolveAuthHeader({}), null);
});

test('builds PKCE authorization_code and refresh_token payloads with Raycast client and extension resource', () => {
  const exchange = buildTokenExchangeBody({
    code: 'code_123',
    codeVerifier: 'verifier_xyz',
    redirectUri: 'https://raycast.com/redirect?packageName=Extension',
  });
  assert.equal(exchange.get('grant_type'), 'authorization_code');
  assert.equal(exchange.get('client_id'), RAYCAST_CLIENT_ID);
  assert.equal(exchange.get('resource'), EXTENSION_RESOURCE);
  assert.equal(exchange.get('code_verifier'), 'verifier_xyz');

  const refresh = buildRefreshTokenBody({ refreshToken: 'ref_123' });
  assert.equal(refresh.get('grant_type'), 'refresh_token');
  assert.equal(refresh.get('resource'), EXTENSION_RESOURCE);
});

test('formats fragrance score using single star glyph and 10-point scale', () => {
  assert.equal(formatFragranceScore(8.95), '★ 9.0/10');
  assert.equal(formatFragranceScore(null), '★ Unrated');
});

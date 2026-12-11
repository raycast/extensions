import { LocalStorage, OAuth } from "@raycast/api";
import { z } from "zod";

import { clearCache } from "./cache";
import { API_RESOURCE, AUTHORIZE_ENDPOINT, CLIENT_ID, REVOKE_ENDPOINT, SCOPE, TOKEN_ENDPOINT } from "./config";

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  expires_in: z.number().optional(),
  id_token: z.string().optional(),
  scope: z.string().optional(),
});

const claimsSchema = z.object({ sub: z.string().min(1) });

const oauth = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Shipmail",
  providerIcon: "icon.png",
  providerId: "shipmail",
  description: "Connect your Shipmail account to read, answer and send email from Raycast.",
});

class TokenRequestError extends Error {
  constructor(readonly status: number) {
    super(`Shipmail refused the sign-in (${status}).`);
  }
}

function postForm(url: string, body: Record<string, string>): Promise<Response> {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
}

async function requestTokens(body: Record<string, string>): Promise<OAuth.TokenResponse> {
  const response = await postForm(TOKEN_ENDPOINT, { ...body, client_id: CLIENT_ID, resource: API_RESOURCE });
  if (!response.ok) throw new TokenRequestError(response.status);
  const parsed: unknown = await response.json();
  return tokenResponseSchema.parse(parsed);
}

async function signIn(): Promise<string> {
  const request = await oauth.authorizationRequest({
    endpoint: AUTHORIZE_ENDPOINT,
    clientId: CLIENT_ID,
    scope: SCOPE,
    extraParameters: { resource: API_RESOURCE },
  });
  const { authorizationCode } = await oauth.authorize(request);
  const tokens = await requestTokens({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
  await oauth.setTokens(tokens);
  return tokens.access_token;
}

async function refresh(refreshToken: string): Promise<string | null> {
  let tokens: OAuth.TokenResponse;
  try {
    tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: refreshToken });
  } catch (error) {
    if (error instanceof TokenRequestError && error.status < 500) {
      await oauth.removeTokens();
      clearCache();
      return null;
    }
    throw error;
  }
  await oauth.setTokens({ ...tokens, refresh_token: tokens.refresh_token ?? refreshToken });
  return tokens.access_token;
}

async function resolveAccessToken(): Promise<string> {
  const tokens = await oauth.getTokens();
  if (tokens?.accessToken && !tokens.isExpired()) return tokens.accessToken;
  if (tokens?.refreshToken) {
    const accessToken = await refresh(tokens.refreshToken);
    if (accessToken) return accessToken;
  }
  return signIn();
}

let pending: Promise<string> | undefined;

// Refresh tokens rotate, so concurrent requests share one refresh instead of racing.
export function getAccessToken(): Promise<string> {
  pending ??= resolveAccessToken().finally(() => {
    pending = undefined;
  });
  return pending;
}

export function userIdOf(accessToken: string): string {
  const payload = accessToken.split(".")[1];
  if (!payload) throw new Error("Shipmail returned an access token Raycast cannot read.");
  const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return claimsSchema.parse(claims).sub;
}

export async function signOut(): Promise<void> {
  const tokens = await oauth.getTokens();
  try {
    const token = tokens?.refreshToken ?? tokens?.accessToken;
    if (token) {
      const response = await postForm(REVOKE_ENDPOINT, {
        token,
        token_type_hint: tokens?.refreshToken ? "refresh_token" : "access_token",
        client_id: CLIENT_ID,
      });
      if (!response.ok) throw new Error(`Shipmail could not revoke the connection (${response.status}).`);
    }
  } finally {
    await oauth.removeTokens();
    await LocalStorage.clear();
    clearCache();
  }
}

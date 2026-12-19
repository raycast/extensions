import { OAuth } from "@raycast/api";

// Frank's OAuth 2.1 authorization server, read from
// https://api.hifrank.ai/.well-known/oauth-authorization-server (checked Nov 30, 2026).
// It supports Client ID Metadata Documents (CIMD), PKCE S256 and token auth method "none",
// so the extension signs in with Raycast's hosted client metadata document and needs no client secret.
export const FRANK_MCP_URL = "https://api.hifrank.ai/mcp";
const AUTHORIZE_URL = "https://api.hifrank.ai/oauth/authorize";
const TOKEN_URL = "https://api.hifrank.ai/oauth/token";
const SCOPE = "research:read research:write";

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.ClientIdMetadataDocument,
  providerName: "Frank",
  providerIcon: "frank-icon.png",
  description: "Connect your Frank account to draft studies and see your recent studies.",
});

type TokenResponse = OAuth.TokenResponse;

async function postToken(params: URLSearchParams): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: params,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Frank sign-in failed (HTTP ${response.status}): ${text.slice(0, 200)}`);
  }
  return (await response.json()) as TokenResponse;
}

async function refresh(refreshToken: string): Promise<TokenResponse> {
  const params = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: OAuth.clientIdMetadataDocument,
    resource: FRANK_MCP_URL,
  });
  const tokens = await postToken(params);
  tokens.refresh_token = tokens.refresh_token ?? refreshToken;
  return tokens;
}

/** Returns a valid Frank access token, running the sign-in flow if needed. */
export async function getAccessToken(): Promise<string> {
  const existing = await client.getTokens();
  if (existing?.accessToken) {
    if (!existing.isExpired()) {
      return existing.accessToken;
    }
    if (existing.refreshToken) {
      try {
        const tokens = await refresh(existing.refreshToken);
        await client.setTokens(tokens);
        return tokens.access_token;
      } catch {
        await client.removeTokens();
      }
    }
  }

  const authRequest = await client.authorizationRequest({
    endpoint: AUTHORIZE_URL,
    scope: SCOPE,
    extraParameters: { resource: FRANK_MCP_URL },
  });
  const { authorizationCode } = await client.authorize(authRequest);
  const tokens = await postToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: authorizationCode,
      code_verifier: authRequest.codeVerifier,
      redirect_uri: authRequest.redirectURI,
      client_id: authRequest.clientId,
      resource: FRANK_MCP_URL,
    }),
  );
  await client.setTokens(tokens);
  return tokens.access_token;
}

/** Drops stored tokens, for example after Frank answers 401. */
export async function signOut(): Promise<void> {
  await client.removeTokens();
}

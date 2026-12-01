import { OAuth } from "@raycast/api";
import { AUTHORIZE_URL, MCP_URL, OAUTH_CLIENT_ID, OAUTH_SCOPES, TOKEN_URL } from "./config";
import { ChatAcademiaError } from "./mcp-protocol";

export const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "ChatAcademia",
  providerIcon: "icon.png",
  providerId: "chatacademia",
  description: "Connect your ChatAcademia account to search papers, verify citations and run research tools.",
});

type TokenResponse = OAuth.TokenResponse & { error?: string; error_description?: string };

async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    // resource = the MCP route, so the token's audience is ChatAcademia's
    // Raycast endpoint (RFC 8707).
    body: new URLSearchParams({ ...params, client_id: OAUTH_CLIENT_ID, resource: MCP_URL }),
  });
  const json = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !json.access_token) {
    throw new ChatAcademiaError(
      json.error_description || json.error || `Sign-in failed (${response.status}). Try again.`,
      "auth",
    );
  }
  return json;
}

let pending: Promise<string> | undefined;

async function authorizeOnce(): Promise<string> {
  const tokens = await oauthClient.getTokens();
  if (tokens?.accessToken) {
    if (!tokens.isExpired()) return tokens.accessToken;
    if (tokens.refreshToken) {
      try {
        const refreshed = await postToken({ grant_type: "refresh_token", refresh_token: tokens.refreshToken });
        // ChatAcademia rotates refresh tokens: keep the new one.
        await oauthClient.setTokens({ ...refreshed, refresh_token: refreshed.refresh_token ?? tokens.refreshToken });
        return refreshed.access_token;
      } catch {
        await oauthClient.removeTokens();
      }
    }
  }
  const request = await oauthClient.authorizationRequest({
    endpoint: AUTHORIZE_URL,
    clientId: OAUTH_CLIENT_ID,
    scope: OAUTH_SCOPES.join(" "),
    extraParameters: { resource: MCP_URL },
  });
  const { authorizationCode } = await oauthClient.authorize(request);
  const fresh = await postToken({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
  await oauthClient.setTokens(fresh);
  return fresh.access_token;
}

// Returns a valid access token: the stored one, a refreshed one, or a new one
// from the ChatAcademia sign-in page. Parallel callers share one sign-in.
export async function authorize(): Promise<string> {
  pending ??= authorizeOnce().finally(() => {
    pending = undefined;
  });
  return pending;
}

export async function isSignedIn(): Promise<boolean> {
  const tokens = await oauthClient.getTokens();
  return Boolean(tokens?.refreshToken || (tokens?.accessToken && !tokens.isExpired()));
}

export async function signOut(): Promise<void> {
  await oauthClient.removeTokens();
}

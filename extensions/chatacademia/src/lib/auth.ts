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

// The token endpoint rejected the grant (RFC 6749 §5.2 answers 400/401, e.g.
// invalid_grant): only then is the stored sign-in useless. Network errors,
// 5xx and rate limits are temporary and keep it.
export class TokenRejectedError extends ChatAcademiaError {
  constructor(message: string) {
    super(message, "auth");
    this.name = "TokenRejectedError";
  }
}

export function isRefreshTokenRejected(status: number): boolean {
  return status === 400 || status === 401;
}

async function postToken(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    // resource = the MCP route, so the token's audience is ChatAcademia's
    // Raycast endpoint (RFC 8707).
    body: new URLSearchParams({ ...params, client_id: OAUTH_CLIENT_ID, resource: MCP_URL }),
  }).catch(() => {
    throw new ChatAcademiaError("Could not reach ChatAcademia. Check your connection and try again.", "unavailable");
  });
  const json = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !json.access_token) {
    const message = json.error_description || json.error || `Sign-in failed (${response.status}). Try again.`;
    if (isRefreshTokenRejected(response.status)) throw new TokenRejectedError(message);
    if (response.status >= 500 || response.status === 429)
      throw new ChatAcademiaError(
        `ChatAcademia sign-in is unavailable (${response.status}). Try again.`,
        "unavailable",
      );
    throw new ChatAcademiaError(message, "auth");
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
      } catch (error) {
        // Keep the sign-in through outages: a dropped connection or a server
        // error does not mean the refresh token is invalid.
        if (!(error instanceof TokenRejectedError)) throw error;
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

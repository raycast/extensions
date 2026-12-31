import { OAuth } from "@raycast/api";

/**
 * Signing in to What Property: the OAuth 2.1 server its AI tools use, with PKCE. Raycast's own
 * Client ID Metadata Document is the client, so nothing is registered for each sign-in and the
 * grant shows in What Property's Settings, AI tools, as Raycast.
 */

const ORIGIN = "https://www.whatproperty.co.uk";
const SCOPES = "checks:read checks:run";
/** The MCP server the token is for (RFC 8707), as What Property's token endpoint expects. */
const RESOURCE = `${ORIGIN}/mcp`;

export class SignedOutError extends Error {
  constructor() {
    super("Sign in to What Property to use this.");
    this.name = "SignedOutError";
  }
}

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.ClientIdMetadataDocument,
  providerName: "What Property",
  providerIcon: "extension-icon.png",
  providerId: "whatproperty",
  description: "Sign in to check properties and see the checks saved to your What Property account.",
  revocationEndpoint: `${ORIGIN}/oauth/revoke`,
});

type TokenReply = { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };

/** The token endpoint turned the grant away (revoked or expired): only then is a sign-in needed. */
class GrantRefusedError extends Error {}

async function tokenRequest(params: Record<string, string>): Promise<OAuth.TokenResponse> {
  let res: Response;
  try {
    res = await fetch(`${ORIGIN}/oauth/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: new URLSearchParams(params).toString(),
    });
  } catch {
    throw new Error("Could not reach What Property. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as TokenReply & { error?: unknown; error_description?: unknown };
  if (!res.ok || typeof body.access_token !== "string") {
    const message =
      typeof body.error_description === "string" ? body.error_description : "Sign-in did not finish. Try again.";
    if (body.error === "invalid_grant" || body.error === "invalid_client") throw new GrantRefusedError(message);
    throw new Error(message);
  }
  return {
    access_token: body.access_token,
    refresh_token: typeof body.refresh_token === "string" ? body.refresh_token : undefined,
    expires_in: typeof body.expires_in === "number" ? body.expires_in : undefined,
    scope: typeof body.scope === "string" ? body.scope : undefined,
  };
}

/** The client id the tokens were issued to: Raycast's metadata document. */
const CLIENT_ID = OAuth.clientIdMetadataDocument;

async function signIn(): Promise<string> {
  const request = await client.authorizationRequest({
    endpoint: `${ORIGIN}/oauth/authorize`,
    scope: SCOPES,
    extraParameters: { resource: RESOURCE },
  });
  const { authorizationCode } = await client.authorize(request);
  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code: authorizationCode,
    redirect_uri: request.redirectURI,
    client_id: request.clientId,
    code_verifier: request.codeVerifier,
    resource: RESOURCE,
  });
  await client.setTokens(tokens);
  return tokens.access_token;
}

/** One refresh at a time: refresh tokens rotate, so a second use of the old one would fail. */
let refreshing: Promise<string> | null = null;

function refresh(refreshToken: string): Promise<string> {
  refreshing ??= (async () => {
    try {
      const tokens = await tokenRequest({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: CLIENT_ID,
        resource: RESOURCE,
      });
      await client.setTokens({ ...tokens, refresh_token: tokens.refresh_token ?? refreshToken });
      return tokens.access_token;
    } catch (error) {
      // Only a grant the site refused (revoked on the site, say) needs a new sign-in. A dropped
      // connection or an outage keeps the tokens, to try again later.
      if (!(error instanceof GrantRefusedError)) throw error;
      await client.removeTokens().catch(() => undefined);
      return signIn();
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/**
 * The member's access token: kept, refreshed when it has lapsed (or `forceRefresh`, after the
 * server turned it away), or from a fresh sign-in.
 */
export async function signedInToken(forceRefresh = false): Promise<string> {
  const tokens = await client.getTokens();
  if (tokens?.accessToken) {
    if (!forceRefresh && !tokens.isExpired()) return tokens.accessToken;
    if (tokens.refreshToken) return refresh(tokens.refreshToken);
  }
  return signIn();
}

export async function isSignedIn(): Promise<boolean> {
  return Boolean((await client.getTokens())?.accessToken);
}

/** Signs out here and ends the grant on What Property, so it leaves Settings, AI tools too. */
export async function signOut(): Promise<void> {
  await client.removeTokens();
}

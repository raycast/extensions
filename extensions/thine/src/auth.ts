import { OAuth } from "@raycast/api";
import { z } from "zod";

const oauth = "https://auth.thine.com/api/auth/oauth2/";
export const resource = "https://mcp.thine.com/mcp";
// Registered as a public OAuth client with PKCE and Raycast's web redirect.
const clientId = "dwIIeOtDPZRdCzjbfUhVWzgqQLaKJnef";
const scope = "mcp:read offline_access";
export const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Thine",
  providerIcon: "extension-icon.png",
  revocationEndpoint: oauth + "revoke",
  description: "Search your Thine meeting notes and conversations. Requires a Thine account with MCP access.",
});

export class SignInError extends Error {}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().positive().optional(),
});

async function exchange(params: Record<string, string>) {
  const response = await fetch(oauth + "token", {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ ...params, client_id: clientId, resource }),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    if (params.refresh_token && response.status === 400) {
      const error = await response.json().catch(() => null);
      if (z.object({ error: z.literal("invalid_grant") }).safeParse(error).success) {
        await client.removeTokens();
        throw new SignInError("Reconnect Thine to continue.");
      }
    }
    throw new Error("Couldn't sign in to Thine.");
  }
  const tokens = tokenSchema.parse(await response.json());
  await client.setTokens({
    accessToken: tokens.access_token,
    expiresIn: tokens.expires_in,
    refreshToken: tokens.refresh_token ?? params.refresh_token,
    scope,
  });
  return tokens.access_token;
}

export async function connect() {
  const request = await client.authorizationRequest({
    endpoint: oauth + "authorize",
    clientId,
    scope,
    extraParameters: { resource },
  });
  const { authorizationCode } = await client.authorize(request);
  await exchange({
    grant_type: "authorization_code",
    code: authorizationCode,
    redirect_uri: request.redirectURI,
    code_verifier: request.codeVerifier,
  });
}

let refreshing: Promise<string> | undefined;
export async function accessToken(rejected?: string): Promise<string> {
  const tokens = await client.getTokens();
  if (!tokens) throw new SignInError("Connect Thine to continue.");
  if (tokens.accessToken !== rejected && !tokens.isExpired()) return tokens.accessToken;
  if (!tokens.refreshToken) {
    await client.removeTokens();
    throw new SignInError("Reconnect Thine to continue.");
  }
  refreshing ??= exchange({ grant_type: "refresh_token", refresh_token: tokens.refreshToken }).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

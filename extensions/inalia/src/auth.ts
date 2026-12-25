import { OAuth } from "@raycast/api";
import { z } from "zod";

const clientId = "6c0cdce1-dc5f-4f63-8936-96b449adf85f";
const vault = new OAuth.PKCEClient({
  providerName: "Inalia",
  providerIcon: "inalia.png",
  providerId: "inalia-api",
  redirectMethod: OAuth.RedirectMethod.Web,
});
const tokens = z.object({
  access_token: z.string(),
  refresh_token: z.string(),
  expires_in: z.number(),
  scope: z.string().optional(),
});

export class LoginRequired extends Error {
  constructor() {
    super("Run Log in to Inalia to connect your account.");
  }
}

export const storedSession = () => vault.getTokens();
export const disconnect = () => vault.removeTokens();

// A response can arrive after another command has replaced the shared session.
export async function rejectAccess(token: string) {
  const current = await vault.getTokens();
  if (current && current.accessToken !== token) {
    throw new Error("Your Inalia session changed. Refresh before trying again.");
  }
  if (current) await disconnect();
  throw new LoginRequired();
}

async function grant(params: Record<string, string>) {
  const res = await fetch("https://oauth.inalia.app/oauth/token", {
    method: "POST",
    redirect: "error",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId, ...params }),
    signal: AbortSignal.timeout(20000),
  });
  const body = await res.json().catch(() => null);
  const refreshing = params.grant_type === "refresh_token";
  if (refreshing) {
    const current = await vault.getTokens();
    if (!current) throw new LoginRequired();
    if (current.refreshToken !== params.refresh_token) {
      // Do not continue a pending operation under a different account.
      throw new Error("Your Inalia session changed. Refresh before trying again.");
    }
  }
  if (!res.ok) {
    if (refreshing && (res.status === 400 || res.status === 401)) {
      if (body?.error === "invalid_grant" || body?.error === "invalid_client") {
        await disconnect();
        throw new LoginRequired();
      }
    }
    throw new Error(`Inalia authorization failed (HTTP ${res.status}). Please try again.`);
  }
  const result = tokens.parse(body);
  await vault.setTokens(result);
  return result.access_token;
}

// Only an explicit login action may open browser consent.
export async function authorize() {
  const request = await vault.authorizationRequest({
    endpoint: "https://api.inalia.app/oauth/connect",
    clientId,
    scope: "api:read api:write api:audience",
  });
  const { authorizationCode } = await vault.authorize(request);
  await grant({
    grant_type: "authorization_code",
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    redirect_uri: request.redirectURI,
  });
}

async function session() {
  const cached = await vault.getTokens();
  if (cached && !cached.isExpired()) return cached.accessToken;
  if (!cached?.refreshToken) throw new LoginRequired();
  return grant({ grant_type: "refresh_token", refresh_token: cached.refreshToken });
}

let pending: Promise<string> | undefined;
export function access() {
  return (pending ??= session().finally(() => {
    pending = undefined;
  }));
}

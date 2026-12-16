import { Cache, OAuth } from "@raycast/api";
import { OAuthService } from "@raycast/utils";

export const ohdearUrl = "https://ohdear.app";
export const changes = new Cache({ namespace: "widget-changes" });
const client = new OAuth.PKCEClient({
  providerId: "oh-dear",
  providerName: "Oh Dear",
  providerIcon: "command-icon.png",
  redirectMethod: OAuth.RedirectMethod.Web,
  description: "Connect to read your team’s monitors and response times.",
});
const service = new OAuthService({
  client,
  clientId: "fc8db961-3007-4e91-b40e-a67be9b1ed0f",
  scope: "raycast:read",
  authorizeUrl: `${ohdearUrl}/oauth/authorize`,
  tokenUrl: `${ohdearUrl}/oauth/token`,
  bodyEncoding: "url-encoded",
});

export class AccessError extends Error {
  constructor() {
    super("Connect to Oh Dear to see your team’s monitors.");
  }
}

export async function disconnect(token: string) {
  if ((await client.getTokens())?.accessToken !== token) return;
  await client.removeTokens();
  changes.set("connection", String(Date.now()));
}

// OAuthService.authorize can start interactive sign-in after a failed refresh. Widgets must never do that.
async function refresh(tokens: OAuth.TokenSet) {
  if (!tokens.refreshToken) {
    await disconnect(tokens.accessToken);
    throw new AccessError();
  }
  const response = await fetch(service.tokenUrl, {
    method: "POST",
    body: new URLSearchParams({
      client_id: service.clientId,
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    }),
    signal: AbortSignal.timeout(15000),
  });
  const next = response.ok ? ((await response.json()) as OAuth.TokenResponse) : undefined;
  const current = await client.getTokens();
  if (current?.accessToken !== tokens.accessToken) {
    if (current && !current.isExpired()) return current.accessToken;
    throw new AccessError();
  }
  if (response.status === 400 || response.status === 401) {
    await disconnect(tokens.accessToken);
    throw new AccessError();
  }
  if (!next) throw new Error(`Oh Dear returned HTTP ${response.status}.`);
  await client.setTokens({ ...next, refresh_token: next.refresh_token ?? tokens.refreshToken });
  return next.access_token;
}

let refreshing: Promise<string> | undefined;

export async function storedToken() {
  const tokens = await client.getTokens();
  if (!tokens) throw new AccessError();
  if (!tokens.isExpired()) return tokens.accessToken;
  refreshing ??= refresh(tokens).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

export async function authorize() {
  try {
    return await storedToken();
  } catch (error) {
    if (!(error instanceof AccessError)) throw error;
    const token = await service.authorize();
    changes.set("connection", String(Date.now()));
    return token;
  }
}

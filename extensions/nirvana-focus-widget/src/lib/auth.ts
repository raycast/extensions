import { OAuth, LocalStorage, getPreferenceValues } from "@raycast/api";
import {
  ENDPOINT,
  CIMD_ID,
  resolveResource,
  trustedUrl,
  resourceMetadataUrls,
  serverMetadataUrls,
  validateMetadata,
  tokenForm,
  type Metadata,
  type Registration,
} from "./oauth-protocol";
const KEY = "nirvana-oauth-registration-v1";
export const SIGN_IN_REQUIRED = "Sign in to Nirvana to view your tasks.";
const options = {
  providerName: "Nirvana",
  providerIcon: "icon.png",
  description: "Connect your Nirvana account to display tasks in Raycast.",
};
function oauth(method: Registration["method"] = "web", revocationEndpoint?: string) {
  return new OAuth.PKCEClient({
    ...options,
    redirectMethod: method === "cimd" ? OAuth.RedirectMethod.ClientIdMetadataDocument : OAuth.RedirectMethod.Web,
    ...(revocationEndpoint ? { revocationEndpoint } : {}),
  });
}
async function request(url: string, init?: RequestInit) {
  return fetch(trustedUrl(url), { ...init, redirect: "error", signal: AbortSignal.timeout(15000) });
}
async function discoverJSON<T>(urls: string[]): Promise<T | undefined> {
  for (const url of urls) {
    try {
      const r = await request(url, { headers: { Accept: "application/json" } });
      if (r.ok) return (await r.json()) as T;
    } catch {
      /* try standard alternate location */
    }
  }
  return undefined;
}
async function discover() {
  let resourceURLs = resourceMetadataUrls(ENDPOINT);
  try {
    const r = await request(ENDPOINT, {
      method: "POST",
      headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "nirvana-focus-raycast", version: "3.0.1" },
        },
      }),
    });
    const match = r.headers.get("www-authenticate")?.match(/resource_metadata\s*=\s*"([^"]+)"/i);
    if (match) resourceURLs = [trustedUrl(match[1]).href, ...resourceURLs];
    await r.body?.cancel();
  } catch {
    /* metadata discovery still works if challenge is unavailable */
  }
  const resource = await discoverJSON<{
    resource?: string;
    authorization_servers?: string[];
    scopes_supported?: string[];
  }>(resourceURLs);
  const audience = resolveResource(resource?.resource);
  const issuer = resource?.authorization_servers?.[0] || new URL(ENDPOINT).origin;
  const raw = await discoverJSON<Metadata>(serverMetadataUrls(issuer));
  if (!raw)
    throw new Error(
      "Could not discover Nirvana OAuth metadata. Check your network or use the optional personal token.",
    );
  const metadata = validateMetadata(raw, issuer);
  return { metadata, audience, scope: (resource?.scopes_supported ?? metadata.scopes_supported ?? []).join(" ") };
}
async function getRegistration() {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Registration;
  } catch {
    return undefined;
  }
}
class TokenError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`Nirvana token exchange failed (${status}${code ? ` / ${code}` : ""}).`);
  }
}
async function exchange(
  reg: Registration,
  grant: { code: string; verifier: string } | { refresh: string },
): Promise<OAuth.TokenResponse> {
  const r = await request(reg.tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: tokenForm(reg, grant),
  });
  const data = (await r.json().catch(() => ({}))) as OAuth.TokenResponse & { error?: string };
  if (!r.ok || !data.access_token) {
    const code = typeof data.error === "string" && /^[a-z_]{1,60}$/.test(data.error) ? data.error : "";
    throw new TokenError(r.status, code);
  }
  return data;
}
let signingIn: Promise<void> | undefined;
export async function signIn() {
  if (signingIn) return signingIn;
  signingIn = (async () => {
    const { metadata: m, scope, audience } = await discover();
    // Prefer CIMD when advertised; otherwise register a public client with the actual Raycast callback.
    const method = m.client_id_metadata_document_supported === true ? "cimd" : "web";
    const client = oauth(method, m.revocation_endpoint);
    const params = { endpoint: m.authorization_endpoint, scope, extraParameters: { resource: audience } };
    let clientId = method === "cimd" ? CIMD_ID : "pending-registration";
    const draft = await client.authorizationRequest({ ...params, clientId });
    const previous = await getRegistration();
    if (method === "web") {
      if (
        previous?.issuer === m.issuer &&
        previous.method === method &&
        previous.redirectURI === draft.redirectURI
      )
        clientId = previous.clientId;
      else {
        if (!m.registration_endpoint)
          throw new Error(
            "Nirvana does not advertise dynamic client registration or CIMD. Use the optional personal token.",
          );
        const r = await request(m.registration_endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({
            client_name: "Nirvana for Raycast",
            redirect_uris: [draft.redirectURI],
            grant_types: ["authorization_code", "refresh_token"],
            response_types: ["code"],
            token_endpoint_auth_method: "none",
            ...(scope ? { scope } : {}),
          }),
        });
        const info = (await r.json().catch(() => ({}))) as {
          client_id?: string;
          token_endpoint_auth_method?: string;
        };
        if (!r.ok || !info.client_id)
          throw new Error(
            `Nirvana refused OAuth client registration (HTTP ${r.status}). Use the optional personal token if the callback is not accepted.`,
          );
        if (info.token_endpoint_auth_method && info.token_endpoint_auth_method !== "none")
          throw new Error("Nirvana registered a confidential client, which Raycast cannot safely use.");
        clientId = info.client_id;
      }
    }
    const req = await client.authorizationRequest({ ...params, clientId });
    if (req.redirectURI !== draft.redirectURI)
      throw new Error("Raycast OAuth callback changed during registration.");
    const reg: Registration = {
      issuer: m.issuer,
      clientId,
      redirectURI: req.redirectURI,
      method,
      tokenEndpoint: m.token_endpoint,
      scope,
      resource: audience,
    };
    const { authorizationCode } = await client.authorize(req);
    const tokens = await exchange(reg, { code: authorizationCode, verifier: req.codeVerifier });
    await LocalStorage.setItem(KEY, JSON.stringify(reg));
    await client.setTokens(tokens);
  })();
  try {
    await signingIn;
  } finally {
    signingIn = undefined;
  }
}
let refreshing: Promise<string> | undefined;
export async function getAccessToken(forceRefresh = false): Promise<string> {
  const reg = await getRegistration();
  const client = oauth(reg?.method);
  const tokens = await client.getTokens();
  if (tokens && reg) {
    if (!forceRefresh && !tokens.isExpired()) return tokens.accessToken;
    if (tokens.refreshToken) {
      if (!refreshing)
        refreshing = (async () => {
          try {
            const next = await exchange(reg, { refresh: tokens.refreshToken! });
            await client.setTokens({ ...next, refresh_token: next.refresh_token || tokens.refreshToken });
            return next.access_token;
          } catch (e) {
            if (e instanceof TokenError && ["invalid_grant", "invalid_token", "invalid_client"].includes(e.code)) {
              await client.removeTokens();
              throw new Error(SIGN_IN_REQUIRED);
            }
            throw e;
          } finally {
            refreshing = undefined;
          }
        })();
      return refreshing;
    }
    await client.removeTokens();
    throw new Error(SIGN_IN_REQUIRED);
  }
  const pat = getPreferenceValues<{ token?: string }>().token?.trim();
  if (pat) return pat;
  throw new Error(SIGN_IN_REQUIRED);
}
export async function signOut() {
  const reg = await getRegistration();
  await oauth(reg?.method).removeTokens();
  await LocalStorage.removeItem(KEY);
}

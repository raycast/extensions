import { DEFAULT_SCOPES, MCP_ENDPOINT } from "./config";
import { PrometheeError } from "./errors";
import { request, type FetchLike } from "./http";
import { asRecord, stringList } from "./objects";
import { resourceMetadataUrl } from "./parse";

export interface OAuthMetadata {
  resource: string;
  issuer: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  revocationEndpoint?: string;
  scope: string;
}

export function protectedResourceMetadataUrls(endpoint: string): string[] {
  const url = new URL(endpoint);
  const path = url.pathname.replace(/\/$/, "");
  return unique([
    `${url.origin}/.well-known/oauth-protected-resource${path}`,
    `${url.origin}/.well-known/oauth-protected-resource`,
  ]);
}

export function authorizationServerMetadataUrls(issuer: string): string[] {
  const url = new URL(issuer);
  const path = url.pathname.replace(/\/$/, "");
  return unique([
    `${url.origin}${path}/.well-known/oauth-authorization-server`,
    path
      ? `${url.origin}/.well-known/oauth-authorization-server${path}`
      : `${url.origin}/.well-known/oauth-authorization-server`,
    `${url.origin}${path}/.well-known/openid-configuration`,
    `${url.origin}/.well-known/openid-configuration`,
  ]);
}

export function selectScope(
  serverMetadata: Record<string, unknown>,
  resourceMetadata?: Record<string, unknown>
): string {
  const supported = stringList(serverMetadata.scopes_supported);
  const resourceScopes = stringList(resourceMetadata?.scopes_supported);
  const allowed = resourceScopes.length ? supported.filter((scope) => resourceScopes.includes(scope)) : supported;
  const pool = allowed.length ? allowed : supported;
  if (!pool.length) return DEFAULT_SCOPES.join(" ");
  const selected = DEFAULT_SCOPES.filter((scope) => pool.includes(scope));
  return (selected.length ? selected : pool).join(" ");
}

export async function discoverOAuth(fetchImpl: FetchLike, endpoint = MCP_ENDPOINT): Promise<OAuthMetadata> {
  const resourceDocument = await loadProtectedResource(fetchImpl, endpoint);
  const resource = asRecord(resourceDocument.json);
  if (!resource) {
    throw new PrometheeError("oauth", "Promethee did not publish OAuth resource settings.", {
      detail: resourceDocument.text,
    });
  }
  const issuer = stringList(resource.authorization_servers)[0];
  if (!issuer) {
    throw new PrometheeError("oauth", "Promethee did not publish an authorization server.");
  }
  const serverDocument = await loadAuthorizationServer(fetchImpl, issuer);
  const server = asRecord(serverDocument);
  if (!server) {
    throw new PrometheeError("oauth", "Promethee did not publish authorization server settings.");
  }
  const authorizationEndpoint = stringField(server, "authorization_endpoint");
  const tokenEndpoint = stringField(server, "token_endpoint");
  if (!authorizationEndpoint || !tokenEndpoint) {
    throw new PrometheeError("oauth", "Promethee's authorization server is missing a sign-in or token URL.");
  }
  return {
    resource: stringField(resource, "resource") ?? endpoint,
    issuer,
    authorizationEndpoint,
    tokenEndpoint,
    registrationEndpoint: stringField(server, "registration_endpoint"),
    revocationEndpoint: stringField(server, "revocation_endpoint"),
    scope: selectScope(server, resource),
  };
}

async function loadProtectedResource(fetchImpl: FetchLike, endpoint: string) {
  const discovered = await resourceMetadataFromChallenge(fetchImpl, endpoint);
  const candidates = unique([...(discovered ? [discovered] : []), ...protectedResourceMetadataUrls(endpoint)]);
  let lastDetail = "";
  for (const url of candidates) {
    const result = await request(fetchImpl, url, { method: "GET", headers: { Accept: "application/json" } });
    if (result.status >= 200 && result.status < 300 && asRecord(result.json)) return result;
    lastDetail = result.text;
  }
  throw new PrometheeError("oauth", "Could not find Promethee's sign-in settings.", { detail: lastDetail });
}

async function resourceMetadataFromChallenge(fetchImpl: FetchLike, endpoint: string): Promise<string | undefined> {
  const result = await request(fetchImpl, endpoint, {
    method: "POST",
    headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "raycast-promethee", version: "1.0.0" },
      },
    }),
  });
  return resourceMetadataUrl(result.headers.get("www-authenticate"));
}

async function loadAuthorizationServer(fetchImpl: FetchLike, issuer: string): Promise<unknown> {
  let lastDetail = "";
  for (const url of authorizationServerMetadataUrls(issuer)) {
    const result = await request(fetchImpl, url, { method: "GET", headers: { Accept: "application/json" } });
    const record = asRecord(result.json);
    if (result.status >= 200 && result.status < 300 && record && typeof record.authorization_endpoint === "string") {
      return record;
    }
    lastDetail = result.text;
  }
  throw new PrometheeError("oauth", "Could not read Promethee's authorization server.", { detail: lastDetail });
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

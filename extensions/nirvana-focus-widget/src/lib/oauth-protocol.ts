export const ENDPOINT = "https://mcp.nirvanahq.com/mcp";
export const CIMD_ID = "https://www.raycast.com/.well-known/oauth-client-metadata/raycast.json";
export type Metadata = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  client_id_metadata_document_supported?: boolean;
  code_challenge_methods_supported?: string[];
  token_endpoint_auth_methods_supported?: string[];
  scopes_supported?: string[];
  revocation_endpoint?: string;
};
export type Registration = {
  issuer: string;
  clientId: string;
  redirectURI: string;
  method: "web" | "cimd";
  tokenEndpoint: string;
  scope: string;
  resource: string;
};
export function trustedUrl(value: string): URL {
  const u = new URL(value);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.hash ||
    u.port ||
    !(u.hostname === "nirvanahq.com" || u.hostname.endsWith(".nirvanahq.com"))
  )
    throw new Error("OAuth discovery returned an unexpected non-Nirvana URL.");
  return u;
}
export function resourceMetadataUrls(resource: string): string[] {
  const u = trustedUrl(resource);
  return [
    ...new Set([
      `${u.origin}/.well-known/oauth-protected-resource${u.pathname === "/" ? "" : u.pathname}`,
      `${u.origin}/.well-known/oauth-protected-resource`,
    ]),
  ];
}
export function serverMetadataUrls(issuer: string): string[] {
  const u = trustedUrl(issuer);
  const path = u.pathname.replace(/\/$/, "");
  return [
    ...new Set([
      `${u.origin}/.well-known/oauth-authorization-server${path}`,
      `${u.origin}${path}/.well-known/openid-configuration`,
      `${u.origin}${path}/.well-known/oauth-authorization-server`,
    ]),
  ];
}
export function validateMetadata(value: Metadata, issuer: string): Metadata {
  if (value.issuer !== issuer) throw new Error("OAuth issuer does not match discovery metadata.");
  for (const u of [
    value.authorization_endpoint,
    value.token_endpoint,
    value.registration_endpoint,
    value.revocation_endpoint,
  ])
    if (u) trustedUrl(u);
  if (!value.authorization_endpoint || !value.token_endpoint)
    throw new Error("Nirvana OAuth endpoints are missing.");
  if (value.code_challenge_methods_supported && !value.code_challenge_methods_supported.includes("S256"))
    throw new Error("Nirvana OAuth does not advertise S256 PKCE.");
  if (value.token_endpoint_auth_methods_supported && !value.token_endpoint_auth_methods_supported.includes("none"))
    throw new Error("Nirvana OAuth does not advertise public-client token exchange.");
  return value;
}
export function tokenForm(reg: Registration, grant: { code: string; verifier: string } | { refresh: string }) {
  const form = new URLSearchParams({ client_id: reg.clientId, resource: reg.resource });
  if ("code" in grant) {
    form.set("grant_type", "authorization_code");
    form.set("code", grant.code);
    form.set("code_verifier", grant.verifier);
    form.set("redirect_uri", reg.redirectURI);
  } else {
    form.set("grant_type", "refresh_token");
    form.set("refresh_token", grant.refresh);
  }
  return form;
}

export function resolveResource(advertised?: string) {
  const endpoint = trustedUrl(ENDPOINT);
  if (!advertised) return ENDPOINT;
  const resource = trustedUrl(advertised);
  if (resource.href === endpoint.href) return ENDPOINT;
  if (resource.href === endpoint.origin + "/") return endpoint.origin;
  throw new Error("Nirvana OAuth resource does not match the MCP endpoint.");
}

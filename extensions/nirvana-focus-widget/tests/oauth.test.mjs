import test from "node:test";
import assert from "node:assert/strict";
import {
  ENDPOINT,
  resolveResource,
  trustedUrl,
  resourceMetadataUrls,
  serverMetadataUrls,
  validateMetadata,
  tokenForm,
} from "../src/lib/oauth-protocol.ts";
const issuer = "https://mcp.nirvanahq.com";
const reg = {
  issuer,
  clientId: "client",
  redirectURI: "https://raycast.com/redirect?packageName=Extension",
  method: "web",
  tokenEndpoint: issuer + "/token",
  scope: "",
  resource: ENDPOINT,
};
test("discovers MCP path and origin metadata", () =>
  assert.deepEqual(resourceMetadataUrls(ENDPOINT), [
    issuer + "/.well-known/oauth-protected-resource/mcp",
    issuer + "/.well-known/oauth-protected-resource",
  ]));
test("supports issuer path metadata", () =>
  assert.equal(serverMetadataUrls(issuer + "/auth")[0], issuer + "/.well-known/oauth-authorization-server/auth"));
test("rejects non-Nirvana domains, credential URLs and non-HTTPS", () => {
  for (const url of [
    "https://nirvanahq.com.evil.com",
    "http://mcp.nirvanahq.com",
    "https://x@mcp.nirvanahq.com",
    "https://mcp.nirvanahq.com:8443",
  ])
    assert.throws(() => trustedUrl(url));
});
test("validates issuer and public PKCE support", () => {
  const m = {
    issuer,
    authorization_endpoint: issuer + "/authorize",
    token_endpoint: issuer + "/token",
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  };
  assert.equal(validateMetadata(m, issuer), m);
  assert.throws(() => validateMetadata({ ...m, issuer: "https://other.nirvanahq.com" }, issuer));
  assert.throws(() => validateMetadata({ ...m, code_challenge_methods_supported: ["plain"] }, issuer));
  assert.throws(() =>
    validateMetadata({ ...m, token_endpoint_auth_methods_supported: ["client_secret_basic"] }, issuer),
  );
});
test("code exchange binds redirect, resource and PKCE verifier", () => {
  const f = tokenForm(reg, { code: "c", verifier: "v" });
  assert.equal(f.get("grant_type"), "authorization_code");
  assert.equal(f.get("redirect_uri"), reg.redirectURI);
  assert.equal(f.get("resource"), ENDPOINT);
  assert.equal(f.get("code_verifier"), "v");
  assert.equal(f.get("client_secret"), null);
});
test("refresh includes client and resource, no authorization code", () => {
  const f = tokenForm(reg, { refresh: "r" });
  assert.equal(f.get("grant_type"), "refresh_token");
  assert.equal(f.get("refresh_token"), "r");
  assert.equal(f.get("client_id"), "client");
  assert.equal(f.get("code"), null);
});

test("accepts the Nirvana endpoint and same-origin OAuth metadata", () => {
  assert.equal(resolveResource(), ENDPOINT);
  assert.equal(resolveResource(ENDPOINT), ENDPOINT);
  assert.equal(resolveResource(issuer), issuer);
  assert.equal(resolveResource(issuer + "/"), issuer);
  assert.throws(() => resolveResource(issuer + "/unrelated"));
  assert.throws(() => resolveResource(issuer + "/mcp?scope=other"));
  assert.throws(() => resolveResource("https://other.nirvanahq.com/mcp"));
});

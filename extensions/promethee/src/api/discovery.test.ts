import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  authorizationServerMetadataUrls,
  discoverOAuth,
  protectedResourceMetadataUrls,
  selectScope,
} from "./discovery";
import type { FetchLike } from "./http";

const resource = {
  resource: "https://mcp.promethee.io/mcp",
  authorization_servers: ["https://auth.example.test/auth/v1"],
  bearer_methods_supported: ["header"],
};

const server = {
  issuer: "https://auth.example.test/auth/v1",
  authorization_endpoint: "https://auth.example.test/auth/v1/oauth/authorize",
  token_endpoint: "https://auth.example.test/auth/v1/oauth/token",
  registration_endpoint: "https://auth.example.test/auth/v1/oauth/clients/register",
  scopes_supported: ["openid", "profile", "email", "phone", "offline_access"],
  code_challenge_methods_supported: ["S256", "plain"],
};

describe("discovery URLs", () => {
  it("builds protected resource and authorization server well-known URLs", () => {
    assert.deepEqual(protectedResourceMetadataUrls("https://mcp.promethee.io/mcp"), [
      "https://mcp.promethee.io/.well-known/oauth-protected-resource/mcp",
      "https://mcp.promethee.io/.well-known/oauth-protected-resource",
    ]);
    const urls = authorizationServerMetadataUrls("https://auth.example.test/auth/v1");
    assert.ok(urls.includes("https://auth.example.test/auth/v1/.well-known/oauth-authorization-server"));
    assert.ok(urls.includes("https://auth.example.test/.well-known/oauth-authorization-server/auth/v1"));
  });

  it("keeps the scopes Promethee and a public client both support", () => {
    assert.equal(selectScope(server, resource), "openid profile email offline_access");
  });
});

describe("discoverOAuth", () => {
  it("follows the WWW-Authenticate resource metadata challenge", async () => {
    const seen: string[] = [];
    const fetchImpl: FetchLike = async (input, init) => {
      const url = String(input);
      seen.push(`${init?.method ?? "GET"} ${url}`);
      if (url === "https://mcp.promethee.io/mcp") {
        return new Response(JSON.stringify({ error: "invalid_token" }), {
          status: 401,
          headers: {
            "www-authenticate":
              'Bearer resource_metadata="https://mcp.promethee.io/.well-known/oauth-protected-resource"',
          },
        });
      }
      if (url.endsWith("/oauth-protected-resource")) return Response.json(resource);
      if (url.includes("oauth-authorization-server")) return Response.json(server);
      return new Response("missing", { status: 404 });
    };
    const metadata = await discoverOAuth(fetchImpl);
    assert.equal(metadata.authorizationEndpoint, server.authorization_endpoint);
    assert.equal(metadata.tokenEndpoint, server.token_endpoint);
    assert.equal(metadata.registrationEndpoint, server.registration_endpoint);
    assert.match(metadata.scope, /offline_access/);
    assert.ok(seen.some((line) => line.startsWith("POST https://mcp.promethee.io/mcp")));
  });

  it("falls back to well-known URLs when the challenge header is missing", async () => {
    const fetchImpl: FetchLike = async (input) => {
      const url = String(input);
      if (url === "https://mcp.promethee.io/mcp") return new Response("nope", { status: 401 });
      if (url === "https://mcp.promethee.io/.well-known/oauth-protected-resource/mcp") return Response.json(resource);
      if (url.endsWith("/.well-known/oauth-authorization-server")) return Response.json(server);
      return new Response("missing", { status: 404 });
    };
    const metadata = await discoverOAuth(fetchImpl);
    assert.equal(metadata.issuer, resource.authorization_servers[0]);
  });
});

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrometheeError } from "./errors";
import type { FetchLike } from "./http";
import { exchangeAuthorizationCode, refreshAccessToken } from "./tokens";

describe("token requests", () => {
  it("exchanges an authorization code with PKCE and the MCP resource", async () => {
    let raw = "";
    const fetchImpl: FetchLike = async (_input, init) => {
      raw = String(init?.body);
      return Response.json({
        access_token: "access",
        refresh_token: "refresh",
        expires_in: 3600,
        token_type: "bearer",
      });
    };
    const tokens = await exchangeAuthorizationCode(fetchImpl, {
      tokenEndpoint: "https://auth.example.test/token",
      clientId: "client",
      code: "code",
      codeVerifier: "verifier",
      redirectUri: "https://raycast.com/redirect?packageName=Extension",
      resource: "https://mcp.promethee.io/mcp",
    });
    const body = new URLSearchParams(raw);
    assert.equal(body.get("grant_type"), "authorization_code");
    assert.equal(body.get("code_verifier"), "verifier");
    assert.equal(body.get("redirect_uri"), "https://raycast.com/redirect?packageName=Extension");
    assert.equal(body.get("resource"), "https://mcp.promethee.io/mcp");
    assert.equal(tokens.access_token, "access");
  });

  it("refreshes and keeps the previous refresh token when a new one is omitted", async () => {
    const fetchImpl: FetchLike = async () => Response.json({ access_token: "next", expires_in: 60 });
    const tokens = await refreshAccessToken(fetchImpl, {
      tokenEndpoint: "https://auth.example.test/token",
      clientId: "client",
      refreshToken: "old-refresh",
      resource: "https://mcp.promethee.io/mcp",
    });
    assert.equal(tokens.access_token, "next");
    assert.equal(tokens.refresh_token, "old-refresh");
  });

  it("turns an invalid refresh grant into a sign-in error", async () => {
    const fetchImpl: FetchLike = async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    await assert.rejects(
      () =>
        refreshAccessToken(fetchImpl, {
          tokenEndpoint: "https://auth.example.test/token",
          clientId: "client",
          refreshToken: "old",
          resource: "https://mcp.promethee.io/mcp",
        }),
      (error: unknown) => error instanceof PrometheeError && error.kind === "unauthenticated"
    );
  });

  it("reports a redirect mismatch from the token endpoint", async () => {
    const fetchImpl: FetchLike = async () => new Response("invalid redirect_uri", { status: 400 });
    await assert.rejects(
      () =>
        exchangeAuthorizationCode(fetchImpl, {
          tokenEndpoint: "https://auth.example.test/token",
          clientId: "client",
          code: "code",
          codeVerifier: "verifier",
          redirectUri: "https://raycast.com/redirect?packageName=Extension",
          resource: "https://mcp.promethee.io/mcp",
        }),
      (error: unknown) => {
        assert.ok(error instanceof PrometheeError);
        assert.match(error.detail ?? "", /packageName=Extension/);
        return true;
      }
    );
  });
});

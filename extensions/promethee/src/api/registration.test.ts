import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrometheeError } from "./errors";
import type { FetchLike } from "./http";
import { RAYCAST_WEB_REDIRECT } from "./config";
import { redirectDiagnostic, redirectUrisForRegistration, registerPublicClient } from "./registration";

describe("dynamic client registration", () => {
  it("registers a public client and includes Raycast redirect URIs", async () => {
    let body = "";
    const fetchImpl: FetchLike = async (_input, init) => {
      body = String(init?.body);
      return Response.json(
        {
          client_id: "public-client",
          token_endpoint_auth_method: "none",
          redirect_uris: JSON.parse(body).redirect_uris,
        },
        { status: 201 }
      );
    };
    const registered = await registerPublicClient(
      fetchImpl,
      "https://auth.example.test/register",
      RAYCAST_WEB_REDIRECT
    );
    assert.equal(registered.clientId, "public-client");
    const sent = JSON.parse(body) as { token_endpoint_auth_method: string; redirect_uris: string[] };
    assert.equal(sent.token_endpoint_auth_method, "none");
    assert.ok(sent.redirect_uris.includes(RAYCAST_WEB_REDIRECT));
    assert.ok(sent.redirect_uris.includes("https://raycast.com/redirect/extension"));
  });

  it("explains a rejected redirect URI", async () => {
    const fetchImpl: FetchLike = async () =>
      new Response(JSON.stringify({ code: 400, error_code: "validation_failed", msg: "invalid redirect_uri" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    await assert.rejects(
      () =>
        registerPublicClient(
          fetchImpl,
          "https://auth.example.test/register",
          "https://raycast.com/redirect?packageName=Extension"
        ),
      (error: unknown) => {
        assert.ok(error instanceof PrometheeError);
        assert.equal(error.kind, "oauth");
        assert.match(error.detail ?? "", /https:\/\/raycast.com\/redirect\?packageName=Extension/);
        assert.match(error.detail ?? "", /invalid redirect_uri/);
        assert.match(error.detail ?? "", /not a secret/);
        return true;
      }
    );
  });

  it("refuses to keep a client secret", async () => {
    const fetchImpl: FetchLike = async () =>
      Response.json(
        { client_id: "secret-client", client_secret: "nope", token_endpoint_auth_method: "none" },
        { status: 201 }
      );
    await assert.rejects(
      () => registerPublicClient(fetchImpl, "https://auth.example.test/register", RAYCAST_WEB_REDIRECT),
      /client secret/i
    );
  });
});

describe("redirect diagnostic", () => {
  it("names the URI and the endpoint", () => {
    const message = redirectDiagnostic({
      redirectUri: RAYCAST_WEB_REDIRECT,
      endpoint: "https://auth.example.test/authorize",
      status: 400,
      body: "invalid redirect_uri",
    });
    assert.match(message, /Redirect URI: https:\/\/raycast.com\/redirect\?packageName=Extension/);
    assert.match(message, /HTTP status: 400/);
    assert.ok(redirectUrisForRegistration("https://example.test/callback").includes("https://example.test/callback"));
  });
});

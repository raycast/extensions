import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PrometheeError } from "./errors";
import type { FetchLike } from "./http";
import {
  disconnectAccount,
  ensureAccessToken,
  resolveClientId,
  type KeyValueStore,
  type OAuthClientPort,
  type OAuthDeps,
} from "./oauth-flow";
import type { OAuthMetadata } from "./discovery";

const metadata: OAuthMetadata = {
  resource: "https://mcp.promethee.io/mcp",
  issuer: "https://auth.example.test/auth/v1",
  authorizationEndpoint: "https://auth.example.test/authorize",
  tokenEndpoint: "https://auth.example.test/token",
  registrationEndpoint: "https://auth.example.test/register",
  scope: "openid profile email offline_access",
};

function memoryStore(initial?: Record<string, string>): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial ?? {}));
  return {
    data,
    async get(key) {
      return data.get(key);
    },
    async set(key, value) {
      data.set(key, value);
    },
    async delete(key) {
      data.delete(key);
    },
  };
}

function jsonFetch(handler: (url: string, init?: RequestInit) => { status?: number; json: unknown }): FetchLike {
  return async (input, init) => {
    const result = handler(String(input), init);
    return Response.json(result.json, { status: result.status ?? 200 });
  };
}

describe("ensureAccessToken", () => {
  it("returns a stored access token that is still valid", async () => {
    const deps = fakeDeps({
      tokens: { accessToken: "stored", isExpired: () => false },
    });
    assert.equal(await ensureAccessToken(deps), "stored");
  });

  it("asks the user to connect when there is no token", async () => {
    const deps = fakeDeps();
    await assert.rejects(
      () => ensureAccessToken(deps),
      (error: unknown) => error instanceof PrometheeError && error.kind === "unauthenticated"
    );
  });

  it("refreshes an expired token with the cached public client", async () => {
    const store = memoryStore({
      "promethee.oauth.public-client": JSON.stringify({
        clientId: "dyn-1",
        redirectUri: "https://raycast.com/redirect?packageName=Extension",
      }),
    });
    let refreshClient = "";
    const deps = fakeDeps({
      store,
      tokens: { accessToken: "old", refreshToken: "refresh", isExpired: () => true },
      fetchImpl: jsonFetch((url, init) => {
        if (url === "https://mcp.promethee.io/mcp") {
          return { status: 401, json: {} };
        }
        if (url.includes("oauth-protected-resource"))
          return { json: { resource: metadata.resource, authorization_servers: [metadata.issuer] } };
        if (url.includes("oauth-authorization-server") || url.includes("openid-configuration"))
          return { json: metadataBody() };
        if (url.endsWith("/token")) {
          refreshClient = new URLSearchParams(String(init?.body)).get("client_id") ?? "";
          return { json: { access_token: "fresh", expires_in: 30 } };
        }
        return { status: 404, json: {} };
      }),
    });
    assert.equal(await ensureAccessToken(deps), "fresh");
    assert.equal(refreshClient, "dyn-1");
    assert.equal(deps.saved?.access_token, "fresh");
  });

  it("signs in, caches the public client, and exchanges the code", async () => {
    const store = memoryStore();
    let registered = false;
    const deps = fakeDeps({
      store,
      fetchImpl: jsonFetch((url, init) => {
        if (url === "https://mcp.promethee.io/mcp") return { status: 401, json: {} };
        if (url.includes("oauth-protected-resource"))
          return { json: { resource: metadata.resource, authorization_servers: [metadata.issuer] } };
        if (url.includes("well-known")) return { json: metadataBody() };
        if (url.endsWith("/register")) {
          registered = true;
          return {
            status: 201,
            json: {
              client_id: "dyn-1",
              token_endpoint_auth_method: "none",
              redirect_uris: ["https://raycast.com/redirect?packageName=Extension"],
            },
          };
        }
        if (url.endsWith("/token")) {
          const body = new URLSearchParams(String(init?.body));
          assert.equal(body.get("code"), "auth-code");
          assert.equal(body.get("client_id"), "dyn-1");
          return { json: { access_token: "granted", refresh_token: "later", expires_in: 3600 } };
        }
        return { status: 404, json: {} };
      }),
    });
    const token = await ensureAccessToken(deps, { interactive: true });
    assert.equal(token, "granted");
    assert.equal(registered, true);
    assert.match([...store.data.values()][0] ?? "", /dyn-1/);
  });

  it("falls back to a pre-registered public client when registration fails", async () => {
    const deps = fakeDeps({
      preferenceClientId: "pre-registered",
      fetchImpl: jsonFetch((url) => {
        if (url.endsWith("/register")) return { status: 500, json: { error: "unavailable" } };
        if (url.endsWith("/token")) return { json: { access_token: "from-preference", expires_in: 10 } };
        if (url === "https://mcp.promethee.io/mcp") return { status: 401, json: {} };
        if (url.includes("oauth-protected-resource"))
          return { json: { resource: metadata.resource, authorization_servers: [metadata.issuer] } };
        return { json: metadataBody() };
      }),
    });
    const token = await ensureAccessToken(deps, { interactive: true });
    assert.equal(token, "from-preference");
  });

  it("disconnects by removing tokens and the cached client", async () => {
    const store = memoryStore({
      "promethee.oauth.public-client":
        '{"clientId":"dyn-1","redirectUri":"https://raycast.com/redirect?packageName=Extension"}',
    });
    let removed = false;
    const deps = fakeDeps({
      store,
      tokens: { accessToken: "stored", isExpired: () => false },
      onRemove: () => {
        removed = true;
      },
    });
    await disconnectAccount(deps);
    assert.equal(removed, true);
    assert.equal(store.data.size, 0);
  });
});

describe("resolveClientId", () => {
  it("reuses a cached client for the same redirect URI", async () => {
    const store = memoryStore({
      "promethee.oauth.public-client": JSON.stringify({
        clientId: "cached",
        redirectUri: "https://raycast.com/redirect?packageName=Extension",
      }),
    });
    const id = await resolveClientId(
      fakeDeps({ store }),
      metadata,
      "https://raycast.com/redirect?packageName=Extension"
    );
    assert.equal(id, "cached");
  });
});

function metadataBody() {
  return {
    issuer: metadata.issuer,
    authorization_endpoint: metadata.authorizationEndpoint,
    token_endpoint: metadata.tokenEndpoint,
    registration_endpoint: metadata.registrationEndpoint,
    scopes_supported: ["openid", "profile", "email", "offline_access"],
  };
}

function fakeDeps(options?: {
  tokens?: { accessToken: string; refreshToken?: string; isExpired: () => boolean };
  fetchImpl?: FetchLike;
  store?: KeyValueStore;
  preferenceClientId?: string;
  onRemove?: () => void;
}): OAuthDeps & { saved?: { access_token: string } } {
  const saved: { access_token: string } = { access_token: "" };
  const client: OAuthClientPort = {
    async getTokens() {
      return options?.tokens;
    },
    async setTokens(tokens) {
      saved.access_token = tokens.access_token;
    },
    async removeTokens() {
      options?.onRemove?.();
    },
    async authorizationRequest(request) {
      return {
        redirectURI: "https://raycast.com/redirect?packageName=Extension",
        codeVerifier: "verifier",
        clientId: request.clientId,
      };
    },
    async authorize() {
      return { authorizationCode: "auth-code" };
    },
  };
  const deps = {
    fetch:
      options?.fetchImpl ??
      jsonFetch((url) => {
        if (url === "https://mcp.promethee.io/mcp") return { status: 401, json: {} };
        if (url.includes("protected-resource"))
          return { json: { resource: metadata.resource, authorization_servers: [metadata.issuer] } };
        return { json: metadataBody() };
      }),
    client,
    store: options?.store ?? memoryStore(),
    preferenceClientId: options?.preferenceClientId,
    saved,
  };
  return deps;
}

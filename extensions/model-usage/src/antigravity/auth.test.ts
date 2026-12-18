import assert from "node:assert/strict";
import test from "node:test";

import {
  AntigravityAccessError,
  antigravityHttpError,
  clearAntigravityAccessTokenCache,
  isAntigravityAccessTokenFresh,
  parseAntigravityKeyringSecret,
  parseAntigravityRefreshResult,
  readAntigravityAccountKey,
  resolveAntigravityAccessToken,
} from "./auth.ts";

test("parseAntigravityKeyringSecret accepts plain JSON credentials", () => {
  const credentials = parseAntigravityKeyringSecret(
    JSON.stringify({
      token: {
        access_token: "access",
        refresh_token: "refresh",
        expiry: "2099-01-01T00:00:00Z",
      },
      auth_method: "oauth",
    }),
  );

  assert.equal(credentials?.token.access_token, "access");
  assert.equal(credentials?.token.refresh_token, "refresh");
  assert.equal(credentials?.auth_method, "oauth");
});

test("parseAntigravityKeyringSecret decodes go-keyring base64 wrapper", () => {
  const json = JSON.stringify({
    token: {
      access_token: "access",
      refresh_token: "refresh",
      expiry: "2099-01-01T00:00:00Z",
    },
  });
  const wrapped = `go-keyring-base64:${Buffer.from(json, "utf-8").toString("base64")}`;

  const credentials = parseAntigravityKeyringSecret(wrapped);
  assert.equal(credentials?.token.access_token, "access");
});

test("isAntigravityAccessTokenFresh honors skew window", () => {
  const now = Date.parse("2026-09-08T12:00:00Z");

  assert.equal(isAntigravityAccessTokenFresh({ access_token: "a", expiry: "2026-09-08T12:02:00Z" }, now), true);
  assert.equal(isAntigravityAccessTokenFresh({ access_token: "a", expiry: "2026-09-08T12:00:30Z" }, now), false);
});

test("resolveAntigravityAccessToken refreshes stale tokens without writing credentials", async () => {
  clearAntigravityAccessTokenCache();

  let refreshed = false;
  const accessToken = await resolveAntigravityAccessToken({
    nowMs: Date.parse("2026-09-08T12:00:00Z"),
    readCredentials: async () => ({
      token: {
        access_token: "stale-access",
        refresh_token: "refresh",
        expiry: "2020-01-01T00:00:00Z",
      },
    }),
    refreshToken: async () => {
      refreshed = true;
      return { accessToken: "fresh-access", expiresIn: 3600 };
    },
  });

  assert.equal(refreshed, true);
  assert.equal(accessToken, "fresh-access");
  clearAntigravityAccessTokenCache();
});

test("resolveAntigravityAccessToken returns null when stale and refresh is impossible", async () => {
  clearAntigravityAccessTokenCache();

  const withoutRefresh = await resolveAntigravityAccessToken({
    nowMs: Date.parse("2026-09-08T12:00:00Z"),
    readCredentials: async () => ({
      token: {
        access_token: "stale-access",
        expiry: "2020-01-01T00:00:00Z",
      },
    }),
    refreshToken: async () => {
      assert.fail("should not refresh without a refresh token");
    },
  });
  assert.equal(withoutRefresh, null);

  const failedRefresh = await resolveAntigravityAccessToken({
    nowMs: Date.parse("2026-09-08T12:00:00Z"),
    readCredentials: async () => ({
      token: {
        access_token: "stale-access",
        refresh_token: "refresh",
        expiry: "2020-01-01T00:00:00Z",
      },
    }),
    refreshToken: async () => null,
  });
  assert.equal(failedRefresh, null);
  clearAntigravityAccessTokenCache();
});

test("resolveAntigravityAccessToken does not reuse cache after credentials change", async () => {
  clearAntigravityAccessTokenCache();
  const nowMs = Date.parse("2026-09-08T12:00:00Z");

  const first = await resolveAntigravityAccessToken({
    nowMs,
    readCredentials: async () => ({
      token: {
        access_token: "stale-a",
        refresh_token: "refresh-a",
        expiry: "2020-01-01T00:00:00Z",
      },
    }),
    refreshToken: async () => ({ accessToken: "fresh-a", expiresIn: 3600 }),
  });
  assert.equal(first, "fresh-a");

  const switched = await resolveAntigravityAccessToken({
    nowMs,
    readCredentials: async () => ({
      token: {
        access_token: "stale-b",
        refresh_token: "refresh-b",
        expiry: "2020-01-01T00:00:00Z",
      },
    }),
    refreshToken: async () => ({ accessToken: "fresh-b", expiresIn: 3600 }),
  });
  assert.equal(switched, "fresh-b");

  const afterLogout = await resolveAntigravityAccessToken({
    nowMs,
    readCredentials: async () => null,
    refreshToken: async () => {
      assert.fail("should not refresh after logout");
    },
  });
  assert.equal(afterLogout, null);
  clearAntigravityAccessTokenCache();
});

test("parseAntigravityRefreshResult reads a fresh token", () => {
  assert.deepEqual(
    parseAntigravityRefreshResult({ data: { access_token: "fresh", expires_in: 3599 }, error: null, status: 200 }),
    { accessToken: "fresh", expiresIn: 3599 },
  );
});

test("parseAntigravityRefreshResult surfaces invalid_grant as an expired sign-in", () => {
  const result = parseAntigravityRefreshResult({
    data: null,
    error: { type: "unknown", message: "HTTP 400: Bad Request" },
    status: 400,
    errorBody: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
  });
  assert.ok("error" in result);
  assert.equal(result.error.type, "unauthorized");
  assert.equal(result.error.message, "Antigravity sign-in expired. Run `agy login`.");
  assert.equal(result.error.hint, "After signing in, press ⌘R to check again.");
});

test("parseAntigravityRefreshResult keeps rate limits (with Retry-After) and server errors apart", () => {
  const limited = parseAntigravityRefreshResult({
    data: null,
    error: { type: "rate_limited", message: "Too many usage checks.", retryAt: 1234 },
    status: 429,
  });
  assert.ok("error" in limited);
  assert.equal(limited.error.type, "rate_limited");
  assert.equal(limited.error.retryAt, 1234);

  const down = parseAntigravityRefreshResult({
    data: null,
    error: { type: "server_error", message: "HTTP 503" },
    status: 503,
  });
  assert.ok("error" in down);
  assert.equal(down.error.type, "server_error");
});

test("antigravityHttpError maps 401 to sign-in and other statuses to api_error", () => {
  assert.equal(
    antigravityHttpError({ data: null, error: { type: "unauthorized", message: "x" }, status: 401 }, "Request").type,
    "unauthorized",
  );
  const other = antigravityHttpError({ data: null, error: { type: "unknown", message: "x" }, status: 404 }, "Request");
  assert.equal(other.type, "api_error");
  assert.equal(other.message, "Request failed (HTTP 404).");
});

test("resolveAntigravityAccessToken throws the refresh error instead of returning null", async () => {
  clearAntigravityAccessTokenCache();
  await assert.rejects(
    resolveAntigravityAccessToken({
      nowMs: Date.parse("2026-09-08T12:00:00Z"),
      readCredentials: async () => ({
        token: { access_token: "stale", refresh_token: "revoked", expiry: "2020-01-01T00:00:00Z" },
      }),
      refreshToken: async () => ({
        error: { type: "unauthorized", message: "Antigravity sign-in expired. Run `agy login`." },
      }),
    }),
    (error) => error instanceof AntigravityAccessError && error.error.type === "unauthorized",
  );
  clearAntigravityAccessTokenCache();
});

test("readAntigravityAccountKey prefers the refresh token and is null without a sign-in", async () => {
  assert.equal(
    await readAntigravityAccountKey(async () => ({ token: { access_token: "a", refresh_token: "r" } })),
    "r",
  );
  assert.equal(await readAntigravityAccountKey(async () => ({ token: { access_token: "a" } })), "a");
  assert.equal(await readAntigravityAccountKey(async () => null), null);
});

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { authorization, defaultApiUrl, shouldUseOAuth } from "../src/utils/auth.ts";
import { createSession } from "../src/utils/session.ts";

test("personal OAuth tokens reach WakaTime as bearer credentials after trimming", () => {
  for (const url of [defaultApiUrl, "https://wakatime.com/api/v1"]) {
    assert.equal(authorization("  waka_tok_example\n", url), "Bearer waka_tok_example");
    assert.equal(authorization("Bearer waka_tok_example", url), "Bearer waka_tok_example");
    assert.equal(authorization("opaque-token", url), "Bearer opaque-token");
  }
});

test("legacy keys and custom server keys retain Basic authentication", () => {
  const uuid = randomUUID();
  for (const [url, value] of [
    [defaultApiUrl, uuid],
    [defaultApiUrl, `waka_${uuid}`],
    ["https://example.org/api/v1", "custom-key"],
  ]) {
    assert.equal(authorization(" " + value + " ", url), "Basic " + Buffer.from(value).toString("base64"));
  }
});

test("missing credentials fail before a request is sent", () => {
  for (const value of [undefined, "", " \t\n"]) assert.throws(() => authorization(value, defaultApiUrl), /preferences/);
});

test("only standard HTTPS WakaTime origins can use the signed-in account", () => {
  assert.ok(shouldUseOAuth("  ", defaultApiUrl));
  assert.ok(shouldUseOAuth(undefined, "https://wakatime.com/api/v1"));
  assert.equal(shouldUseOAuth("manual", defaultApiUrl), false);
  for (const url of [
    "https://api.wakatime.com.example.org/api/v1",
    "http://api.wakatime.com/api/v1",
    "https://api.wakatime.com:8080/api/v1",
    "https://example.org/api/v1",
  ])
    assert.equal(shouldUseOAuth(undefined, url), false);
});

function mockService() {
  let stored = "existing";
  let expired = false;
  let authorizations = 0;
  return {
    get authorizations() {
      return authorizations;
    },
    expire() {
      expired = true;
    },
    async authorize() {
      authorizations++;
      return stored;
    },
    client: {
      async getTokens() {
        return stored ? { accessToken: stored, isExpired: () => expired } : undefined;
      },
      async removeTokens() {
        stored = "";
      },
    },
  };
}

test("concurrent summary calls share authorization and a cancelled sign-in can retry", async () => {
  const service = mockService();
  const session = createSession(service, false);
  assert.deepEqual(await Promise.all([session.token(), session.token()]), ["existing", "existing"]);
  assert.equal(service.authorizations, 1);
  const original = service.authorize;
  service.authorize = async () => {
    throw new Error("Cancelled");
  };
  await assert.rejects(session.token(), /Cancelled/);
  service.authorize = original;
  assert.equal(await session.token(), "existing");
});

test("background refresh reads stored tokens without initiating consent", async () => {
  const service = mockService();
  const session = createSession(service, true);
  assert.equal(await session.token(), "existing");
  service.expire();
  await assert.rejects(session.token(), /Show Summary/);
  await service.client.removeTokens();
  await assert.rejects(session.token(), /Show Summary/);
  assert.equal(service.authorizations, 0);
});

test("a late 401 cannot log out a newly signed-in account", async () => {
  const service = mockService();
  const session = createSession(service, false);
  await session.invalidate("old-token");
  assert.equal((await service.client.getTokens())?.accessToken, "existing");
  await session.invalidate("existing");
  assert.equal(await service.client.getTokens(), undefined);
});

import assert from "node:assert/strict";
import test from "node:test";

import { getMuseAuthPath, isMuseLoginToken, parseMuseAuthFile, parseMuseKeychainValue } from "./auth.ts";
import { parseMuseResponse } from "./fetcher.ts";

test("parseMuseResponse reads plan, email and both windows, and never keeps the API key", () => {
  const result = parseMuseResponse({
    is_subs_active: true,
    require_payment: false,
    subs_tier_name: "Muse Code Power Usage",
    user_email: "me@example.com",
    api_key: "LLM|secret",
    subs_usage: {
      window: { used_percent: 12.5, window_duration_mins: 300, resets_at: 1_800_000_000 },
      weekly: { used_percent: 40, resets_at: 1_800_100_000 },
    },
  });
  assert.equal(result.error, null);
  assert.deepEqual(result.usage, {
    plan: "Muse Code Power Usage",
    email: "me@example.com",
    usageReported: true,
    session: { usedPercent: 12.5, resetsAt: new Date(1_800_000_000_000).toISOString() },
    weekly: { usedPercent: 40, resetsAt: new Date(1_800_100_000_000).toISOString() },
    requiresPayment: false,
  });
  assert.doesNotMatch(JSON.stringify(result), /secret/);
});

test("parseMuseResponse marks usage unreported when Muse leaves out subs_usage", () => {
  const result = parseMuseResponse({ is_subs_active: true, subs_usage: null });
  assert.equal(result.usage?.usageReported, false);
  assert.equal(result.usage?.session, null);
  assert.equal(result.usage?.weekly, null);
});

test("parseMuseResponse reports accounts without a subscription", () => {
  assert.equal(parseMuseResponse({ is_subs_active: false }).error?.type, "no_subscription");
  assert.equal(parseMuseResponse(null).error?.type, "parse_error");
  assert.equal(
    parseMuseResponse({ is_subs_active: true, subs_usage: { window: { used_percent: "x" } } }).error?.type,
    "parse_error",
  );
});

test("Muse credentials come from auth.json or the Keychain JSON value", () => {
  assert.equal(parseMuseAuthFile(JSON.stringify({ providers: { meta: { access_token: " dca:abc " } } })), "dca:abc");
  assert.equal(parseMuseAuthFile(JSON.stringify({ mechanism: "oauth", storage: "keychain" })), null);
  assert.equal(parseMuseAuthFile("not json"), null);
  assert.equal(parseMuseKeychainValue(JSON.stringify({ access_token: "dca:xyz" })), "dca:xyz");
  assert.equal(parseMuseKeychainValue("dca:raw"), "dca:raw");
  assert.equal(parseMuseKeychainValue("garbage"), null);
  assert.equal(isMuseLoginToken("dca:1"), true);
  assert.equal(isMuseLoginToken("LLM_1"), false);
  assert.equal(getMuseAuthPath({}, "/home/me"), "/home/me/.config/muse/auth.json");
  assert.equal(getMuseAuthPath({ MUSE_AUTH_PATH: "/tmp/a.json" }, "/home/me"), "/tmp/a.json");
});

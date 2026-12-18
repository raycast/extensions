import assert from "node:assert/strict";
import test from "node:test";

import { getDevinCredentialPaths, parseDevinCredentials, toDevinApiKey } from "./auth.ts";
import { parseDevinResponse } from "./fetcher.ts";

const status = (planStatus: Record<string, unknown>) => ({ userStatus: { email: "me@example.com", planStatus } });

test("parseDevinResponse reads daily and weekly remaining percentages", () => {
  const result = parseDevinResponse(
    status({
      planInfo: { planName: "Pro" },
      dailyQuotaRemainingPercent: 72,
      dailyQuotaResetAtUnix: "1800000000",
      weeklyQuotaRemainingPercent: 55.5,
      weeklyQuotaResetAtUnix: 1_800_500_000,
      overageBalanceMicros: "2500000",
    }),
  );
  assert.equal(result.error, null);
  assert.deepEqual(result.usage, {
    email: "me@example.com",
    plan: "Pro",
    daily: { remainingPercent: 72, resetsAt: new Date(1_800_000_000_000).toISOString() },
    weekly: { remainingPercent: 55.5, resetsAt: new Date(1_800_500_000_000).toISOString() },
    overageBalance: 2.5,
  });
});

test("parseDevinResponse treats an omitted percentage with a reset as exhausted", () => {
  const result = parseDevinResponse(status({ weeklyQuotaResetAtUnix: 1_800_500_000 }));
  assert.equal(result.usage?.weekly?.remainingPercent, 0);
  assert.equal(result.usage?.daily, null);
});

test("parseDevinResponse folds a hidden daily quota into the weekly row", () => {
  const result = parseDevinResponse(
    status({ planInfo: { planName: "Max", hideDailyQuota: true }, dailyQuotaRemainingPercent: 30 }),
  );
  assert.equal(result.usage?.daily, null);
  assert.deepEqual(result.usage?.weekly, { remainingPercent: 30, resetsAt: null });
});

test("parseDevinResponse rejects unexpected shapes", () => {
  assert.equal(parseDevinResponse({}).error?.type, "parse_error");
  assert.equal(parseDevinResponse(status({ dailyQuotaRemainingPercent: "lots" })).error?.type, "parse_error");
});

test("Devin tokens come from credentials.toml and get the session prefix once", () => {
  assert.equal(parseDevinCredentials('# devin\napi_token = "abc123"\n'), "abc123");
  assert.equal(parseDevinCredentials("[auth]\ntoken = 'xyz' # comment\n"), "xyz");
  assert.equal(parseDevinCredentials('user = "me"\n'), null);
  assert.equal(toDevinApiKey("abc"), "devin-session-token$abc");
  assert.equal(toDevinApiKey("devin-session-token$abc"), "devin-session-token$abc");
  assert.deepEqual(getDevinCredentialPaths({}, "/home/me"), ["/home/me/.local/share/devin/credentials.toml"]);
  assert.deepEqual(getDevinCredentialPaths({ XDG_DATA_HOME: "/xdg" }, "/home/me"), [
    "/xdg/devin/credentials.toml",
    "/home/me/.local/share/devin/credentials.toml",
  ]);
});

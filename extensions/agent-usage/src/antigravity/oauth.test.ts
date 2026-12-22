import assert from "node:assert/strict";
import test from "node:test";

import { fetchAntigravityOauthUsage } from "./oauth.ts";

const CLOUD_CODE_QUOTA_FIXTURE = {
  groups: [
    {
      buckets: [
        {
          bucketId: "gemini-weekly",
          displayName: "Weekly Limit Remaining",
          window: "weekly",
          resetTime: "2099-12-24T12:00:00Z",
          description: "Weekly Gemini pool",
          remainingFraction: 0.74,
        },
        {
          bucketId: "gemini-5h",
          displayName: "Five Hour Limit Remaining",
          window: "5h",
          resetTime: "2099-12-24T10:00:00Z",
          remainingFraction: 0.91,
        },
      ],
      displayName: "Gemini Models",
      description: "Models within this group: Gemini Flash, Gemini Pro",
    },
    {
      buckets: [
        {
          bucketId: "3p-weekly",
          displayName: "Weekly Limit Remaining",
          window: "weekly",
          resetTime: "2099-12-24T12:00:00Z",
          remainingFraction: 1,
        },
        {
          bucketId: "3p-5h",
          displayName: "Five Hour Limit Remaining",
          window: "5h",
          resetTime: "2099-12-24T10:00:00Z",
          remainingFraction: 0.5,
        },
      ],
      displayName: "Claude and GPT models",
      description: "Models within this group: Claude Opus, Claude Sonnet, GPT-OSS",
    },
  ],
  description: "Within each group, models share a weekly limit and a 5-hour limit.",
};

test("fetchAntigravityOauthUsage parses Cloud Code quota summary", async () => {
  const result = await fetchAntigravityOauthUsage(
    async () => "test-access-token",
    async (url, accessToken, body) => {
      assert.equal(accessToken, "test-access-token");
      assert.deepEqual(body, {});
      if (url.endsWith("retrieveUserQuotaSummary")) {
        return { data: CLOUD_CODE_QUOTA_FIXTURE, error: null };
      }
      if (url.endsWith("retrieveUserQuota")) {
        return { data: null, error: { type: "api_error", message: "HTTP 404" } };
      }
      if (url.endsWith("loadCodeAssist")) {
        return {
          data: {
            currentTier: { name: "Antigravity" },
            paidTier: { name: "Google AI Pro" },
          },
          error: null,
        };
      }
      assert.fail(`unexpected POST ${url}`);
    },
    async (url, accessToken) => {
      assert.equal(accessToken, "test-access-token");
      assert.match(url, /userinfo$/);
      return { data: { email: "user@example.com" }, error: null };
    },
  );

  assert.ok(result);
  assert.equal(result?.error, null);
  assert.equal(result?.usage?.quotaGroups?.length, 2);
  assert.equal(result?.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result?.usage?.quotaGroups?.[0].buckets[0].percentLeft, 74);
  assert.equal(result?.usage?.primaryModel, null);
  assert.equal(result?.usage?.accountEmail, "user@example.com");
  assert.equal(result?.usage?.accountPlan, "Google AI Pro");
});

test("fetchAntigravityOauthUsage keeps quota when identity helpers fail", async () => {
  const result = await fetchAntigravityOauthUsage(
    async () => "test-access-token",
    async (url) => {
      if (url.endsWith("retrieveUserQuotaSummary")) {
        return { data: CLOUD_CODE_QUOTA_FIXTURE, error: null };
      }
      return { data: null, error: { type: "api_error", message: "HTTP 500" } };
    },
    async () => ({ data: null, error: { type: "api_error", message: "HTTP 401" } }),
  );

  assert.equal(result?.error, null);
  assert.equal(result?.usage?.accountEmail, null);
  assert.equal(result?.usage?.accountPlan, null);
  assert.equal(result?.usage?.quotaGroups?.length, 2);
});

test("fetchAntigravityOauthUsage returns null when credentials are missing", async () => {
  const result = await fetchAntigravityOauthUsage(async () => null);
  assert.equal(result, null);
});

test("fetchAntigravityOauthUsage merges summary windows with per-model pools per family", async () => {
  // Live payload shape when no quota window is open: the summary carries
  // window-labeled unmetered buckets (full fraction, no reset time) for the
  // Claude/GPT group only, while RetrieveUserQuota keeps per-model values with
  // reset times. Dates are relative to now so window labels are deterministic.
  const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

  const result = await fetchAntigravityOauthUsage(
    async () => "test-access-token",
    async (url) => {
      if (url.endsWith("retrieveUserQuotaSummary")) {
        return {
          data: {
            groups: [
              {
                displayName: "Claude and GPT models",
                buckets: [
                  {
                    bucketId: "3p-weekly",
                    displayName: "Weekly Limit Remaining",
                    window: "weekly",
                    remainingFraction: 1,
                  },
                  {
                    bucketId: "3p-5h",
                    displayName: "Five Hour Limit Remaining",
                    window: "5h",
                    remainingFraction: 1,
                  },
                ],
              },
            ],
          },
          error: null,
        };
      }
      if (url.endsWith("retrieveUserQuota")) {
        return {
          data: {
            buckets: [
              { modelId: "claude-opus-5-5-high", remainingFraction: 1, resetTime: inHours(5) },
              { modelId: "gemini-2.5-flash", remainingFraction: 0.61131704, resetTime: inHours(1) },
              { modelId: "gemini-3-flash", remainingFraction: 0.61131704, resetTime: inHours(1) },
              { modelId: "tab_flash_lite_preview", remainingFraction: 1 },
            ],
          },
          error: null,
        };
      }
      return { data: null, error: { type: "api_error", message: "HTTP 500" } };
    },
    async () => ({ data: null, error: { type: "api_error", message: "HTTP 401" } }),
  );

  assert.equal(result?.error, null);
  assert.equal(result?.usage?.models.length, 3);
  assert.equal(result?.usage?.primaryModel?.modelId, "gemini-2.5-flash");
  assert.equal(result?.usage?.primaryModel?.percentLeft, 61);
  assert.equal(result?.usage?.secondaryModel?.modelId, "claude-opus-5-5-high");
  assert.equal(result?.usage?.secondaryModel?.percentLeft, 100);
  // Gemini keeps its pool even though the summary has no Gemini group; its 5hr
  // row comes from per-model data (reset ~1h out → 5h window label).
  assert.equal(result?.usage?.quotaGroups?.length, 2);
  assert.equal(result?.usage?.quotaGroups?.[0].displayName, "Gemini models");
  assert.equal(result?.usage?.quotaGroups?.[0].buckets.length, 1);
  assert.equal(result?.usage?.quotaGroups?.[0].buckets[0].percentLeft, 61);
  assert.equal(result?.usage?.quotaGroups?.[0].buckets[0].displayName, "Five Hour Limit Remaining");
  assert.equal(result?.usage?.quotaGroups?.[0].buckets[0].window, "5h");
  // Claude/GPT: the per-model 5hr row wins (it has a reset time), the summary's
  // 5hr row is deduped, and the summary's weekly row fills the gap. The per-model
  // reset (now + 5h) is a placeholder, so the row normalizes to unmetered.
  assert.equal(result?.usage?.quotaGroups?.[1].displayName, "Claude and GPT models");
  assert.equal(result?.usage?.quotaGroups?.[1].buckets.length, 2);
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[0].window, "5h");
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[0].percentLeft, 100);
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[0].resetsIn, "unknown");
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[0].resetAt, null);
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[1].window, "weekly");
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[1].percentLeft, 100);
  assert.equal(result?.usage?.quotaGroups?.[1].buckets[1].resetsIn, "unknown");
});

test("fetchAntigravityOauthUsage reports an error when neither endpoint yields quota data", async () => {
  const result = await fetchAntigravityOauthUsage(
    async () => "test-access-token",
    async (url) => {
      if (url.endsWith("retrieveUserQuotaSummary")) {
        return {
          data: {
            groups: [
              {
                displayName: "Claude and GPT models",
                buckets: [{ bucketId: "3p-weekly", remainingFraction: 1 }],
              },
            ],
          },
          error: null,
        };
      }
      return { data: null, error: { type: "api_error", message: "HTTP 500" } };
    },
    async () => ({ data: null, error: { type: "api_error", message: "HTTP 401" } }),
  );

  assert.equal(result?.usage, null);
  assert.equal(result?.error?.type, "api_error");
});

import assert from "node:assert/strict";
import test from "node:test";

test("mapAntigravityError maps probe not_running to user-facing error", async () => {
  const { mapAntigravityError } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  const mapped = mapAntigravityError(new AntigravityProbeError("not_running", "not running"));

  assert.equal(mapped.type, "not_running");
  assert.match(mapped.message, /not detected/i);
});

test("mapAntigravityError maps generic Error to unknown", async () => {
  const { mapAntigravityError } = await import("./fetcher.ts");

  const mapped = mapAntigravityError(new Error("boom"));

  assert.equal(mapped.type, "unknown");
  assert.equal(mapped.message, "boom");
});

test("fetchAntigravityUsage falls back to command model configs when user status cannot be parsed", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");

  let callCount = 0;

  const fetchRawStatus = async (preferredSource?: "GetCommandModelConfigs" | "GetUserStatus") => {
    callCount += 1;

    if (callCount === 1) {
      assert.equal(preferredSource, undefined);
      return {
        source: "GetUserStatus" as const,
        payload: {
          code: 0,
          userStatus: {
            cascadeModelConfigData: {},
          },
        },
      };
    }

    assert.equal(preferredSource, "GetCommandModelConfigs");

    return {
      source: "GetCommandModelConfigs" as const,
      payload: {
        code: 0,
        clientModelConfigs: [
          {
            label: "Gemini Flash",
            modelOrAlias: { model: "gemini-flash" },
            quotaInfo: { remainingFraction: 0.4, resetTime: "2099-12-24T12:00:00Z" },
          },
        ],
      },
    };
  };

  const result = await fetchAntigravityUsage(fetchRawStatus as never);

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage?.primaryModel?.label, "Gemini Flash");
  assert.equal(callCount, 2);
});

test("fetchAntigravityUsage falls back to OAuth when local probe is not_running", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  let oauthCalled = false;

  const result = await fetchAntigravityUsage(
    async () => {
      throw new AntigravityProbeError("not_running", "not running");
    },
    async () => {
      oauthCalled = true;
      return {
        usage: {
          accountEmail: null,
          accountPlan: null,
          models: [],
          primaryModel: null,
          secondaryModel: null,
          tertiaryModel: null,
          quotaGroups: [
            {
              displayName: "Gemini Models",
              buckets: [
                {
                  bucketId: "gemini-weekly",
                  displayName: "Weekly",
                  window: "weekly",
                  percentLeft: 80,
                  resetsIn: "2d",
                  resetAt: null,
                },
              ],
            },
          ],
        },
        error: null,
      };
    },
    async () => null,
  );

  assert.equal(oauthCalled, true);
  assert.equal(result.error, null);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 80);
});

test("fetchAntigravityUsage keeps probe error when CLI and OAuth credentials are unavailable", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  const result = await fetchAntigravityUsage(
    async () => {
      throw new AntigravityProbeError("not_running", "not running");
    },
    async () => null,
    async () => null,
  );

  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "not_running");
});

test("fetchAntigravityUsage preserves explicit summary windows and leaves ambiguous rows unlabeled", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");

  const now = Date.now();
  const weeklyReset = new Date(now + 60 * 60 * 1000).toISOString();
  const fiveHourReset = new Date(now + 2 * 60 * 60 * 1000).toISOString();
  const ambiguousReset = new Date(now + 3 * 60 * 60 * 1000).toISOString();
  const result = await fetchAntigravityUsage(async () => ({
    source: "GetUserStatus",
    payload: { code: 0, userStatus: { cascadeModelConfigData: { clientModelConfigs: [] } } },
    quotaSummaryPayload: {
      response: {
        groups: [
          {
            displayName: "Claude and GPT models",
            buckets: [
              {
                bucketId: "3p-weekly",
                displayName: "Weekly Limit Remaining",
                window: "weekly",
                remainingFraction: 0.75,
                resetTime: weeklyReset,
              },
              {
                bucketId: "3p-5h",
                displayName: "Five Hour Limit Remaining",
                window: "5h",
                remainingFraction: 0.5,
                resetTime: fiveHourReset,
              },
              {
                bucketId: "3p-ambiguous",
                displayName: "Limit Remaining",
                remainingFraction: 0.4,
                resetTime: ambiguousReset,
              },
            ],
          },
        ],
      },
    },
  }));

  assert.equal(result.error, null);
  const buckets = result.usage?.quotaGroups?.[0].buckets;
  assert.equal(buckets?.length, 3);
  assert.deepEqual(
    buckets?.map((bucket) => bucket.window),
    ["weekly", "5h", "unknown"],
  );
  assert.equal(buckets?.[0].percentLeft, 75);
  assert.equal(buckets?.[0].resetAt, weeklyReset);
  assert.equal(buckets?.[1].percentLeft, 50);
  assert.equal(buckets?.[2].displayName, "Limit Remaining");
});

test("fetchAntigravityUsage falls back to OAuth when no local API port answers", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  const flashModel = {
    label: "gemini-2.5-flash",
    modelId: "gemini-2.5-flash",
    percentLeft: 61,
    resetsIn: "1h",
    resetAt: null,
  };
  let oauthCalled = false;

  const result = await fetchAntigravityUsage(
    async () => {
      throw new AntigravityProbeError("port_detection_failed", "no working API port found");
    },
    async () => {
      oauthCalled = true;
      return {
        usage: {
          accountEmail: null,
          accountPlan: null,
          models: [flashModel],
          primaryModel: flashModel,
          secondaryModel: null,
          tertiaryModel: null,
        },
        error: null,
      };
    },
    async () => null,
  );

  assert.equal(oauthCalled, true);
  assert.equal(result.error, null);
  assert.equal(result.usage?.primaryModel?.percentLeft, 61);
});

test("fetchAntigravityUsage prefers agy CLI quota groups on missing_csrf and enriches email/plan from OAuth", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  const result = await fetchAntigravityUsage(
    async () => {
      throw new AntigravityProbeError("missing_csrf", "Antigravity CSRF token not found");
    },
    async () => ({
      usage: {
        accountEmail: "user@example.com",
        accountPlan: "Google AI Ultra",
        models: [],
        primaryModel: null,
        secondaryModel: null,
        tertiaryModel: null,
        quotaGroups: [
          {
            displayName: "Claude and GPT models",
            buckets: [
              {
                bucketId: "3p-weekly",
                displayName: "Weekly Limit Remaining",
                window: "weekly",
                percentLeft: 100,
                resetsIn: "unknown",
                resetAt: null,
              },
            ],
          },
        ],
      },
      error: null,
    }),
    async () => ({
      usage: {
        accountEmail: null,
        accountPlan: null,
        models: [],
        primaryModel: null,
        secondaryModel: null,
        tertiaryModel: null,
        quotaGroups: [
          {
            displayName: "Gemini Models",
            buckets: [
              {
                bucketId: "gemini-weekly",
                displayName: "Weekly Limit Remaining",
                window: "weekly",
                percentLeft: 98,
                resetsIn: "6d 18h",
                resetAt: "2099-12-30T08:03:45.000Z",
              },
            ],
          },
          {
            displayName: "Claude and GPT models",
            buckets: [
              {
                bucketId: "3p-weekly",
                displayName: "Weekly Limit Remaining",
                window: "weekly",
                percentLeft: 100,
                resetsIn: "unknown",
                resetAt: null,
              },
            ],
          },
        ],
      },
      error: null,
    }),
  );

  assert.equal(result.error, null);
  assert.equal(result.usage?.accountEmail, "user@example.com");
  assert.equal(result.usage?.accountPlan, "Google AI Ultra");
  assert.equal(result.usage?.quotaGroups?.length, 2);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 98);
});

test("fetchAntigravityUsage returns agy CLI quota even when OAuth fallback fails", async () => {
  const { fetchAntigravityUsage } = await import("./fetcher.ts");
  const { AntigravityProbeError } = await import("./probe.ts");

  const result = await fetchAntigravityUsage(
    async () => {
      throw new AntigravityProbeError("not_running", "not running");
    },
    async () => {
      throw new Error("oauth unavailable");
    },
    async () => ({
      usage: {
        accountEmail: null,
        accountPlan: null,
        models: [],
        primaryModel: null,
        secondaryModel: null,
        tertiaryModel: null,
        quotaGroups: [
          {
            displayName: "Gemini Models",
            buckets: [
              {
                bucketId: "gemini-5h",
                displayName: "Five Hour Limit Remaining",
                window: "5h",
                percentLeft: 75,
                resetsIn: "3h",
                resetAt: "2099-12-23T18:00:00.000Z",
              },
            ],
          },
        ],
      },
      error: null,
    }),
  );

  assert.equal(result.error, null);
  assert.equal(result.usage?.accountEmail, null);
  assert.equal(result.usage?.accountPlan, null);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 75);
});

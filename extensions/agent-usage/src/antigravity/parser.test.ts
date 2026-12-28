import assert from "node:assert/strict";
import test from "node:test";

test("parseAntigravityUserStatusResponse parses account and prioritized models", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const response = {
    code: 0,
    userStatus: {
      email: "user@example.com",
      planStatus: {
        planInfo: {
          planDisplayName: "Antigravity Pro",
        },
      },
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: "Gemini Flash",
            modelOrAlias: { model: "gemini-flash" },
            quotaInfo: { remainingFraction: 0.2, resetTime: "2099-12-24T12:00:00Z" },
          },
          {
            label: "Claude 4 Opus",
            modelOrAlias: { model: "claude-4-opus" },
            quotaInfo: { remainingFraction: 0.5, resetTime: "2099-12-24T10:00:00Z" },
          },
          {
            label: "Gemini Pro High",
            modelOrAlias: { model: "gemini-pro-high" },
            quotaInfo: { remainingFraction: 0.8, resetTime: "2099-12-24T11:00:00Z" },
          },
        ],
      },
    },
  };

  const result = parseAntigravityUserStatusResponse(response);

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage?.accountEmail, "user@example.com");
  assert.equal(result.usage?.accountPlan, "Antigravity Pro");
  assert.equal(result.usage?.primaryModel?.label, "Gemini Pro High");
  assert.equal(result.usage?.secondaryModel?.label, "Gemini Flash");
  assert.equal(result.usage?.tertiaryModel?.label, "Claude 4 Opus");
});

test("parseAntigravityCommandModelConfigsResponse supports fallback payload", async () => {
  const { parseAntigravityCommandModelConfigsResponse } = await import("./parser.ts");

  const response = {
    code: "OK",
    clientModelConfigs: [
      {
        label: "Other Model",
        modelOrAlias: { model: "other-model" },
        quotaInfo: { remainingFraction: 0.3, resetTime: "2099-12-24T10:00:00Z" },
      },
      {
        label: "Another Model",
        modelOrAlias: { model: "another-model" },
        quotaInfo: { remainingFraction: 0.6, resetTime: "2099-12-24T11:00:00Z" },
      },
    ],
  };

  const result = parseAntigravityCommandModelConfigsResponse(response);

  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage?.accountEmail, null);
  assert.equal(result.usage?.accountPlan, null);
  assert.equal(result.usage?.primaryModel?.label, "Other Model");
  assert.equal(result.usage?.secondaryModel?.label, "Another Model");
});

test("formatResetTime supports ISO and epoch values", async () => {
  const { formatResetTime } = await import("../agents/format.ts");

  const originalNow = Date.now;
  Date.now = () => new Date("2026-01-01T00:00:00Z").getTime();

  try {
    assert.equal(formatResetTime("2026-01-01T00:30:00Z"), "30m");
    assert.equal(formatResetTime(String(Math.floor(new Date("2026-01-01T02:00:00Z").getTime() / 1000))), "2h");
  } finally {
    Date.now = originalNow;
  }
});

test("parseAntigravityUserStatusResponse falls back to Claude Sonnet when Opus is unavailable", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const response = {
    code: 0,
    userStatus: {
      email: "user@example.com",
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: "Claude 3.7 Sonnet",
            modelOrAlias: { model: "claude-3-7-sonnet" },
            quotaInfo: { remainingFraction: 0.6, resetTime: "2099-12-24T10:00:00Z" },
          },
          {
            label: "Gemini Pro High",
            modelOrAlias: { model: "gemini-pro-high" },
            quotaInfo: { remainingFraction: 0.7, resetTime: "2099-12-24T11:00:00Z" },
          },
          {
            label: "Gemini Flash",
            modelOrAlias: { model: "gemini-flash" },
            quotaInfo: { remainingFraction: 0.5, resetTime: "2099-12-24T12:00:00Z" },
          },
        ],
      },
    },
  };

  const result = parseAntigravityUserStatusResponse(response);

  assert.equal(result.error, null);
  assert.equal(result.usage?.primaryModel?.label, "Gemini Pro High");
  assert.equal(result.usage?.secondaryModel?.label, "Gemini Flash");
  assert.equal(result.usage?.tertiaryModel?.label, "Claude 3.7 Sonnet");
});

test("parseAntigravityUserStatusResponse returns parse_error for invalid payload", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const result = parseAntigravityUserStatusResponse({ code: 0, userStatus: { cascadeModelConfigData: {} } });

  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "parse_error");
});

test("selectDisplayModels selects any Claude/Gemini Pro models and fills remaining slots up to 3", async () => {
  const { selectDisplayModels } = await import("./parser.ts");

  const models = [
    {
      label: "Claude 3.5 Haiku",
      modelId: "claude-haiku",
      percentLeft: 90,
      resetsIn: "1h",
      resetAt: null,
    },
    {
      label: "Gemini 1.5 Pro",
      modelId: "gemini-pro-1.5",
      percentLeft: 40,
      resetsIn: "1h",
      resetAt: null,
    },
    {
      label: "Claude 3.7 Sonnet (Thinking)",
      modelId: "claude-sonnet-thinking",
      percentLeft: 20,
      resetsIn: "1h",
      resetAt: null,
    },
  ];

  const ordered = selectDisplayModels(models);

  // Should have selected:
  // 1. Gemini Pro model (Gemini 1.5 Pro, via isGeminiPro fallback)
  // 2. Claude model (Claude 3.5 Haiku, via isClaudeAny fallback)
  // 3. Since no Gemini Flash exists, the 3rd slot is filled by the remaining Claude 3.7 Sonnet (Thinking)
  assert.equal(ordered.length, 3);
  assert.equal(ordered[0].modelId, "gemini-pro-1.5");
  assert.equal(ordered[1].modelId, "claude-haiku");
  assert.equal(ordered[2].modelId, "claude-sonnet-thinking");
});

test("parseAntigravityUserStatusResponse parses detailed quota groups when provided", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const response = {
    code: 0,
    userStatus: {
      email: "kevin@example.com",
      planStatus: { planInfo: { planName: "Pro" } },
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: "Claude 3.7 Sonnet",
            modelOrAlias: { model: "claude-3-7-sonnet" },
            quotaInfo: { remainingFraction: 0.6, resetTime: "2099-12-24T10:00:00Z" },
          },
        ],
      },
    },
  };

  const quotaSummary = {
    response: {
      groups: [
        {
          displayName: "Gemini Models",
          description: "Gemini Flash, Gemini Pro",
          buckets: [
            {
              bucketId: "gemini-weekly",
              displayName: "Weekly Limit",
              window: "weekly",
              remainingFraction: 0.74,
              resetTime: "2099-12-24T12:00:00Z",
            },
          ],
        },
      ],
    },
  };

  const result = parseAntigravityUserStatusResponse(response, quotaSummary);

  assert.equal(result.error, null);
  assert.ok(result.usage?.quotaGroups);
  assert.equal(result.usage?.quotaGroups?.length, 1);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 74);
});

test("parseAntigravityUserStatusResponse accepts quota groups without legacy model configs", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const response = {
    code: 0,
    userStatus: {
      email: "kevin@example.com",
      planStatus: { planInfo: { planName: "Pro" } },
      cascadeModelConfigData: {
        clientModelConfigs: [],
      },
    },
  };

  const quotaSummary = {
    response: {
      groups: [
        {
          displayName: "Gemini Models",
          buckets: [
            {
              bucketId: "gemini-daily",
              displayName: "Daily Limit",
              window: "daily",
              remainingFraction: 0.31,
              resetTime: "2099-12-24T12:00:00Z",
            },
          ],
        },
      ],
    },
  };

  const result = parseAntigravityUserStatusResponse(response, quotaSummary);

  assert.equal(result.error, null);
  assert.equal(result.usage?.models.length, 0);
  assert.equal(result.usage?.primaryModel, null);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 31);
});

test("parseAntigravityQuotaSummaryResponse accepts Cloud Code top-level groups", async () => {
  const { parseAntigravityQuotaSummaryResponse } = await import("./parser.ts");

  const cloudCodeResponse = {
    groups: [
      {
        displayName: "Gemini Models",
        description: "Models within this group: Gemini Flash, Gemini Pro",
        buckets: [
          {
            bucketId: "gemini-weekly",
            displayName: "Weekly Limit Remaining",
            window: "weekly",
            remainingFraction: 0.8789438,
            resetTime: "2099-12-24T12:00:00Z",
          },
          {
            bucketId: "gemini-5h",
            displayName: "Five Hour Limit Remaining",
            window: "5h",
            remainingFraction: 1,
            resetTime: "2099-12-24T10:00:00Z",
          },
        ],
      },
      {
        displayName: "Claude and GPT models",
        description: "Models within this group: Claude Opus, Claude Sonnet, GPT-OSS",
        buckets: [
          {
            bucketId: "3p-weekly",
            displayName: "Weekly Limit Remaining",
            window: "weekly",
            remainingFraction: 1,
            resetTime: "2099-12-24T12:00:00Z",
          },
        ],
      },
    ],
    description: "Within each group, models share a weekly limit and a 5-hour limit.",
  };

  const result = parseAntigravityQuotaSummaryResponse(cloudCodeResponse, {
    email: "user@example.com",
    plan: "Google AI Pro",
  });

  assert.equal(result.error, null);
  assert.equal(result.usage?.quotaGroups?.length, 2);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 88);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[1].percentLeft, 100);
  assert.equal(result.usage?.primaryModel, null);
  assert.equal(result.usage?.accountEmail, "user@example.com");
  assert.equal(result.usage?.accountPlan, "Google AI Pro");
});

test("extractAntigravityPlanFromLoadCodeAssist prefers paidTier name", async () => {
  const { extractAntigravityPlanFromLoadCodeAssist } = await import("./parser.ts");

  assert.equal(
    extractAntigravityPlanFromLoadCodeAssist({
      currentTier: { name: "Antigravity" },
      paidTier: { name: "Google AI Pro" },
    }),
    "Google AI Pro",
  );
  assert.equal(extractAntigravityPlanFromLoadCodeAssist({ currentTier: { name: "Antigravity" } }), "Antigravity");
});

test("parseAntigravityUserStatusResponse ignores quota groups without usable buckets", async () => {
  const { parseAntigravityUserStatusResponse } = await import("./parser.ts");

  const response = {
    code: 0,
    userStatus: {
      cascadeModelConfigData: {
        clientModelConfigs: [
          {
            label: "Gemini Pro High",
            modelOrAlias: { model: "gemini-pro-high" },
            quotaInfo: { remainingFraction: 0.8, resetTime: "2099-12-24T11:00:00Z" },
          },
        ],
      },
    },
  };

  const quotaSummary = {
    response: {
      groups: [
        {
          displayName: "Empty group",
          buckets: [{}],
        },
      ],
    },
  };

  const result = parseAntigravityUserStatusResponse(response, quotaSummary);

  assert.equal(result.error, null);
  assert.equal(result.usage?.primaryModel?.label, "Gemini Pro High");
  assert.equal(result.usage?.quotaGroups, undefined);
});

test("parseAntigravityQuotaSummaryResponse keeps window-labeled unmetered buckets, drops unlabeled sentinels", async () => {
  const { parseAntigravityQuotaSummaryResponse } = await import("./parser.ts");

  // Live payload shape when no quota window is open: window-labeled buckets at
  // full fraction with no resetTime. The limits exist, so their rows stay
  // visible (resets render as "unknown").
  const stub = {
    groups: [
      {
        displayName: "Claude and GPT models",
        buckets: [
          { bucketId: "3p-weekly", displayName: "Weekly Limit Remaining", window: "weekly", remainingFraction: 1 },
          { bucketId: "3p-5h", displayName: "Five Hour Limit Remaining", window: "5h", remainingFraction: 1 },
        ],
      },
    ],
  };

  const stubResult = parseAntigravityQuotaSummaryResponse(stub);
  assert.equal(stubResult.error, null);
  assert.equal(stubResult.usage?.quotaGroups?.length, 1);
  assert.equal(stubResult.usage?.quotaGroups?.[0].buckets.length, 2);
  assert.equal(stubResult.usage?.quotaGroups?.[0].buckets[0].percentLeft, 100);
  assert.equal(stubResult.usage?.quotaGroups?.[0].buckets[0].resetsIn, "unknown");

  // Unlabeled sentinels (no window, no reset time) are still dropped.
  const unlabeled = {
    groups: [{ displayName: "Claude and GPT models", buckets: [{ bucketId: "3p-weekly", remainingFraction: 1 }] }],
  };

  const unlabeledResult = parseAntigravityQuotaSummaryResponse(unlabeled);
  assert.equal(unlabeledResult.usage, null);
  assert.equal(unlabeledResult.error?.type, "parse_error");

  // A full bucket WITH a reset time is real data and must be kept.
  const real = {
    groups: [
      {
        displayName: "Gemini Models",
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "Five Hour Limit Remaining",
            window: "5h",
            remainingFraction: 1,
            resetTime: "2099-12-24T10:00:00Z",
          },
        ],
      },
    ],
  };

  const realResult = parseAntigravityQuotaSummaryResponse(real);
  assert.equal(realResult.error, null);
  assert.equal(realResult.usage?.quotaGroups?.[0].buckets[0].percentLeft, 100);
});

test("isPlaceholderReset detects resets anchored to request time + 5h", async () => {
  const { isPlaceholderReset } = await import("./parser.ts");

  const nowMs = Date.parse("2026-12-20T20:00:00.000Z");
  const at = (iso: string) => iso;

  assert.equal(isPlaceholderReset(null, nowMs), false);
  assert.equal(isPlaceholderReset(at("2026-12-20T21:00:00.000Z"), nowMs), false); // +1h: real window
  assert.equal(isPlaceholderReset(at("2026-12-21T01:00:00.000Z"), nowMs), true); // exactly +5h
  assert.equal(isPlaceholderReset(at("2026-12-21T01:00:30.000Z"), nowMs), true); // +5h within tolerance
  assert.equal(isPlaceholderReset(at("2026-12-21T01:02:00.000Z"), nowMs), false); // +5h2m: outside tolerance
  assert.equal(isPlaceholderReset(at("2026-12-27T20:00:00.000Z"), nowMs), false); // weekly horizon
  assert.equal(isPlaceholderReset(at("not-a-date"), nowMs), false);
});

test("parseAntigravityQuotaSummaryResponse normalizes placeholder resets to unmetered rows", async () => {
  const { parseAntigravityQuotaSummaryResponse } = await import("./parser.ts");

  // Full fraction with reset = now + 5h (dynamic so the parse-time check sees it).
  const placeholderReset = new Date(Date.now() + 5 * 3600_000).toISOString();
  const result = parseAntigravityQuotaSummaryResponse({
    groups: [
      {
        displayName: "Gemini Models",
        buckets: [
          {
            bucketId: "gemini-5h",
            displayName: "Five Hour Limit Remaining",
            window: "5h",
            remainingFraction: 1,
            resetTime: placeholderReset,
          },
        ],
      },
    ],
  });

  assert.equal(result.error, null);
  const bucket = result.usage?.quotaGroups?.[0].buckets[0];
  assert.equal(bucket?.displayName, "Five Hour Limit Remaining");
  assert.equal(bucket?.percentLeft, 100);
  assert.equal(bucket?.resetAt, null);
  assert.equal(bucket?.resetsIn, "unknown");
});

test("parseAntigravityQuotaSummaryResponse keeps an explicit weekly reset near five hours", async () => {
  const { parseAntigravityQuotaSummaryResponse } = await import("./parser.ts");

  const resetTime = new Date(Date.now() + 5 * 3600_000).toISOString();
  const result = parseAntigravityQuotaSummaryResponse({
    groups: [
      {
        displayName: "Claude and GPT models",
        buckets: [
          {
            bucketId: "3p-weekly",
            displayName: "Weekly Limit Remaining",
            window: "weekly",
            remainingFraction: 1,
            resetTime,
          },
        ],
      },
    ],
  });

  assert.equal(result.error, null);
  const bucket = result.usage?.quotaGroups?.[0].buckets[0];
  assert.equal(bucket?.window, "weekly");
  assert.equal(bucket?.resetAt, resetTime);
  assert.notEqual(bucket?.resetsIn, "unknown");
});

test("parseAntigravityQuotaSummaryResponse parses agy usage --json command.data snake_case payloads", async () => {
  const { parseAntigravityQuotaSummaryResponse } = await import("./parser.ts");

  const result = parseAntigravityQuotaSummaryResponse({
    status: "SUCCESS",
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            buckets: [
              {
                id: "gemini-weekly",
                name: "Weekly Limit Remaining",
                window: "weekly",
                remaining_fraction: 0.9789,
                reset_time: "2099-12-30T08:03:45Z",
              },
              {
                id: "gemini-5h",
                name: "Five Hour Limit Remaining",
                window: "5h",
                remaining_fraction: 0.99,
                reset_time: "2099-12-23T18:03:45Z",
              },
            ],
          },
          {
            name: "Claude and GPT models",
            buckets: [
              {
                id: "3p-weekly",
                name: "Weekly Limit Remaining",
                window: "weekly",
                remaining_fraction: 1,
              },
            ],
          },
        ],
      },
    },
  });

  assert.equal(result.error, null);
  assert.equal(result.usage?.quotaGroups?.length, 2);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini Models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].bucketId, "gemini-weekly");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 98);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].resetAt, "2099-12-30T08:03:45.000Z");
  assert.equal(result.usage?.quotaGroups?.[1].buckets[0].percentLeft, 100);
  assert.equal(result.usage?.quotaGroups?.[1].buckets[0].resetAt, null);
});

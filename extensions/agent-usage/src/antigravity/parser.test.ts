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

test("parseAntigravityUserQuotaResponse maps per-model buckets and drops unmetered sentinels", async () => {
  const { parseAntigravityUserQuotaResponse } = await import("./parser.ts");

  const nowMs = Date.parse("2099-12-24T09:00:00.000Z");
  const result = parseAntigravityUserQuotaResponse(
    {
      buckets: [
        { modelId: "claude-opus-5-5-high", remainingFraction: 1, resetTime: "2099-12-24T12:00:00Z" },
        { modelId: "gemini-2.5-flash", remainingFraction: 0.61131704, resetTime: "2099-12-24T10:00:00Z" },
        { modelId: "gemini-3-flash", remainingFraction: 0.61131704, resetTime: "2099-12-24T10:00:00Z" },
        { modelId: "tab_flash_lite_preview", remainingFraction: 1 },
      ],
    },
    { email: "user@example.com", plan: "Google AI Pro" },
    nowMs,
  );

  assert.equal(result.error, null);
  assert.equal(result.usage?.models.length, 3);
  assert.equal(result.usage?.accountEmail, "user@example.com");
  assert.equal(result.usage?.accountPlan, "Google AI Pro");
  assert.equal(result.usage?.primaryModel?.modelId, "gemini-2.5-flash");
  assert.equal(result.usage?.primaryModel?.percentLeft, 61);
  assert.equal(result.usage?.secondaryModel?.modelId, "claude-opus-5-5-high");
  assert.equal(result.usage?.secondaryModel?.percentLeft, 100);
  assert.equal(result.usage?.tertiaryModel?.modelId, "gemini-3-flash");
  assert.equal(result.usage?.quotaGroups?.length, 2);
  assert.equal(result.usage?.quotaGroups?.[0].displayName, "Gemini models");
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].percentLeft, 61);
  assert.equal(result.usage?.quotaGroups?.[0].buckets[0].displayName, "Five Hour Limit Remaining");
  assert.equal(result.usage?.quotaGroups?.[1].displayName, "Claude and GPT models");
  assert.equal(result.usage?.quotaGroups?.[1].buckets[0].percentLeft, 100);
});

test("buildAntigravityPoolGroups partitions by family, then by window within each family", async () => {
  const { buildAntigravityPoolGroups } = await import("./parser.ts");

  const model = (modelId: string, percentLeft: number, resetAt: string | null) => ({
    label: modelId,
    modelId,
    percentLeft,
    resetsIn: "1h",
    resetAt,
  });

  // nowMs = 2099-12-24T09:00Z: the 10:00 resets are ~1h out (5h window), the
  // next-day reset is ~25h out (weekly window), the 12:00 resets ~3h out (5h).
  const nowMs = Date.parse("2099-12-24T09:00:00.000Z");
  const groups = buildAntigravityPoolGroups(
    [
      model("claude-opus-5-5-high", 100, "2099-12-24T12:00:00.000Z"),
      model("claude-sonnet-5-5-high", 100, "2099-12-24T12:00:00.000Z"),
      model("gemini-2.5-flash", 61, "2099-12-24T10:00:00.000Z"),
      model("gemini-3-flash", 61, "2099-12-24T10:00:00.000Z"),
      // Same fraction as the other Gemini models but a different reset time:
      // a second window (bucket) inside the same Gemini group.
      model("gemini-2.5-pro", 61, "2099-12-25T10:00:00.000Z"),
    ],
    nowMs,
  );

  assert.equal(groups.length, 2);
  // Gemini group first, with one bucket per distinct window, soonest reset first.
  assert.equal(groups[0].displayName, "Gemini models");
  assert.equal(groups[0].buckets.length, 2);
  assert.equal(groups[0].buckets[0].percentLeft, 61);
  assert.equal(groups[0].buckets[0].resetAt, "2099-12-24T10:00:00.000Z");
  assert.equal(groups[0].buckets[0].displayName, "Five Hour Limit Remaining");
  assert.equal(groups[0].buckets[0].window, "5h");
  assert.equal(groups[0].buckets[1].resetAt, "2099-12-25T10:00:00.000Z");
  assert.equal(groups[0].buckets[1].displayName, "Weekly Limit Remaining");
  assert.equal(groups[0].buckets[1].window, "weekly");
  assert.equal(groups[0].description, undefined);
  assert.equal(groups[1].displayName, "Claude and GPT models");
  assert.equal(groups[1].buckets.length, 1);
  assert.equal(groups[1].buckets[0].percentLeft, 100);
  assert.equal(groups[1].buckets[0].displayName, "Five Hour Limit Remaining");
  assert.equal(groups[1].description, undefined);
});

test("buildAntigravityPoolGroups never merges families that share fraction and reset time", async () => {
  const { buildAntigravityPoolGroups } = await import("./parser.ts");

  // Right after a reset every pool is full and reset times align; families must
  // still stay separate (this merge is what made the two pools disappear).
  const model = (modelId: string) => ({
    label: modelId,
    modelId,
    percentLeft: 100,
    resetsIn: "5h",
    resetAt: "2099-12-24T12:00:00.000Z",
  });

  const groups = buildAntigravityPoolGroups(
    [model("claude-opus-5-5-high"), model("gemini-2.5-flash"), model("gemini-3-flash")],
    Date.parse("2099-12-24T09:00:00.000Z"),
  );

  assert.equal(groups.length, 2);
  assert.equal(groups[0].displayName, "Gemini models");
  assert.equal(groups[0].buckets[0].percentLeft, 100);
  assert.equal(groups[0].buckets[0].window, "5h");
  assert.equal(groups[1].displayName, "Claude and GPT models");
  assert.equal(groups[1].buckets[0].percentLeft, 100);
  assert.equal(groups[1].buckets[0].window, "5h");
});

test("mergeAntigravityQuotaGroups merges per family, preferring per-model rows for covered windows", async () => {
  const { mergeAntigravityQuotaGroups } = await import("./parser.ts");

  const summaryGroups = [
    {
      displayName: "Claude and GPT models",
      description: "Models within this group: Claude Opus 5.5",
      buckets: [
        {
          bucketId: "3p-weekly",
          displayName: "Weekly Limit Remaining",
          window: "weekly",
          percentLeft: 100,
          resetsIn: "unknown",
          resetAt: null,
        },
        {
          bucketId: "3p-5h",
          displayName: "Five Hour Limit Remaining",
          window: "5h",
          percentLeft: 100,
          resetsIn: "unknown",
          resetAt: null,
        },
      ],
    },
  ];
  const poolGroups = [
    {
      displayName: "Gemini models",
      buckets: [
        {
          bucketId: "gemini-0",
          displayName: "Five Hour Limit Remaining",
          window: "5h",
          percentLeft: 61,
          resetsIn: "1h",
          resetAt: "2099-12-24T10:00:00.000Z",
        },
      ],
    },
    {
      displayName: "Claude and GPT models",
      buckets: [
        {
          bucketId: "thirdParty-0",
          displayName: "Five Hour Limit Remaining",
          window: "5h",
          percentLeft: 100,
          resetsIn: "5h",
          resetAt: "2099-12-24T12:00:00.000Z",
        },
      ],
    },
  ];

  const merged = mergeAntigravityQuotaGroups(summaryGroups, poolGroups);

  assert.equal(merged.length, 2);
  // Gemini keeps its pool even though the summary has no Gemini group.
  assert.equal(merged[0].displayName, "Gemini models");
  assert.equal(merged[0].buckets.length, 1);
  assert.equal(merged[0].buckets[0].percentLeft, 61);
  // Claude/GPT: per-model 5h row wins (it has a reset time), the summary's 5h
  // row is deduped, and the summary's weekly row fills the gap.
  assert.equal(merged[1].displayName, "Claude and GPT models");
  assert.equal(merged[1].buckets.length, 2);
  assert.equal(merged[1].buckets[0].window, "5h");
  assert.equal(merged[1].buckets[0].resetsIn, "5h");
  assert.equal(merged[1].buckets[1].window, "weekly");
  assert.equal(merged[1].buckets[1].resetsIn, "unknown");
});

test("parseAntigravityUserQuotaResponse returns parse_error when every bucket is an unmetered sentinel", async () => {
  const { parseAntigravityUserQuotaResponse } = await import("./parser.ts");

  const result = parseAntigravityUserQuotaResponse({
    buckets: [
      { modelId: "tab_flash_lite_preview", remainingFraction: 1 },
      { modelId: "tab_jump_flash_lite_preview", remainingFraction: 1 },
    ],
  });

  assert.equal(result.usage, null);
  assert.equal(result.error?.type, "parse_error");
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

test("buildAntigravityPoolGroups renders full placeholder pools as unmetered 5h rows", async () => {
  const { buildAntigravityPoolGroups } = await import("./parser.ts");

  const nowMs = Date.parse("2026-12-20T20:00:00.000Z");
  const model = (modelId: string) => ({
    label: modelId,
    modelId,
    percentLeft: 100,
    resetsIn: "4h 59m",
    resetAt: "2026-12-21T01:00:00.000Z", // now + 5h exactly: placeholder
  });

  const groups = buildAntigravityPoolGroups(
    [model("gemini-2.5-flash"), model("gemini-3-flash"), model("claude-opus-5-5-high")],
    nowMs,
  );

  assert.equal(groups.length, 2);
  for (const group of groups) {
    assert.equal(group.buckets.length, 1);
    assert.equal(group.buckets[0].displayName, "Five Hour Limit Remaining");
    assert.equal(group.buckets[0].window, "5h");
    assert.equal(group.buckets[0].percentLeft, 100);
    // Normalized so the renderer shows the kickoff label, not a stuck countdown.
    assert.equal(group.buckets[0].resetAt, null);
    assert.equal(group.buckets[0].resetsIn, "unknown");
  }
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

test("mergeAntigravityQuotaGroups prefers the row with a real reset for a shared window", async () => {
  const { mergeAntigravityQuotaGroups } = await import("./parser.ts");

  const bucket = (window: string, resetAt: string | null, resetsIn: string) => ({
    bucketId: `${window}-${resetAt ?? "none"}`,
    displayName: window === "5h" ? "Five Hour Limit Remaining" : "Weekly Limit Remaining",
    window,
    percentLeft: 100,
    resetsIn,
    resetAt,
  });

  // Pool row is a normalized placeholder (no reset); summary row for the same
  // window has a real reset — the summary row must win.
  const merged = mergeAntigravityQuotaGroups(
    [
      {
        displayName: "Claude and GPT models",
        buckets: [bucket("5h", "2026-12-21T01:59:02.000Z", "4h 58m")],
      },
    ],
    [
      {
        displayName: "Claude and GPT models",
        buckets: [bucket("5h", null, "unknown")],
      },
    ],
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].buckets.length, 1);
  assert.equal(merged[0].buckets[0].resetAt, "2026-12-21T01:59:02.000Z");
  assert.equal(merged[0].buckets[0].resetsIn, "4h 58m");
});

import assert from "node:assert/strict";
import test from "node:test";

import type { httpFetch } from "../agents/http.ts";
import { fetchCodexDisplayName, parseCodexApiResponse, parseCodexDisplayName, parseCodexUserId } from "./fetcher.ts";

const PLUS_RESPONSE = {
  plan_type: "plus",
  rate_limit: {
    primary_window: {
      used_percent: 2,
      limit_window_seconds: 604800,
      reset_after_seconds: 601818,
      reset_at: 1784488693,
    },
    secondary_window: null,
  },
  credits: {
    has_credits: false,
    unlimited: false,
    balance: "0",
  },
};

test("parseCodexApiResponse handles Plus plan (only weekly window, secondary_window=null)", () => {
  const result = parseCodexApiResponse(PLUS_RESPONSE);

  assert.equal(result.error, null);
  assert.ok(result.usage, "usage should be present");
  assert.equal(result.usage!.account, "Plus");
  assert.equal(result.usage!.fiveHourLimit, undefined, "Plus has no 5h limit");
  assert.ok(result.usage!.weeklyLimit, "weekly limit should be present");
  assert.equal(result.usage!.weeklyLimit!.percentageRemaining, 98);
  assert.equal(result.usage!.weeklyLimit!.limitWindowSeconds, 604800);
  assert.equal(result.usage!.codeReviewLimit, undefined);
  assert.equal(result.usage!.credits.balance, "0");
});

test("parseCodexApiResponse handles Pro/Team plan (both windows)", () => {
  const proResponse = {
    plan_type: "pro",
    rate_limit: {
      primary_window: {
        used_percent: 30,
        limit_window_seconds: 18000,
        reset_after_seconds: 5000,
      },
      secondary_window: {
        used_percent: 60,
        limit_window_seconds: 604800,
        reset_after_seconds: 100000,
      },
    },
    credits: { has_credits: true, unlimited: false, balance: "100" },
  };

  const result = parseCodexApiResponse(proResponse);
  assert.equal(result.error, null);
  assert.ok(result.usage);
  assert.equal(result.usage!.account, "Pro 20x");
  assert.ok(result.usage!.fiveHourLimit, "5h should be present");
  assert.ok(result.usage!.weeklyLimit, "weekly should be present");
  assert.equal(result.usage!.fiveHourLimit!.percentageRemaining, 70);
  assert.equal(result.usage!.fiveHourLimit!.limitWindowSeconds, 18000);
  assert.equal(result.usage!.weeklyLimit!.percentageRemaining, 40);
  assert.equal(result.usage!.weeklyLimit!.limitWindowSeconds, 604800);
});

test("parseCodexApiResponse handles reversed windows (smaller secondary)", () => {
  const reversed = {
    plan_type: "team",
    rate_limit: {
      primary_window: {
        used_percent: 60,
        limit_window_seconds: 604800,
        reset_after_seconds: 100000,
      },
      secondary_window: {
        used_percent: 30,
        limit_window_seconds: 18000,
        reset_after_seconds: 5000,
      },
    },
  };

  const result = parseCodexApiResponse(reversed);
  assert.equal(result.error, null);
  assert.equal(result.usage!.fiveHourLimit!.limitWindowSeconds, 18000);
  assert.equal(result.usage!.weeklyLimit!.limitWindowSeconds, 604800);
});

test("parseCodexApiResponse picks code review limit when present", () => {
  const response = {
    plan_type: "pro",
    rate_limit: {
      primary_window: { used_percent: 10, limit_window_seconds: 18000, reset_after_seconds: 5000 },
      secondary_window: { used_percent: 20, limit_window_seconds: 604800, reset_after_seconds: 100000 },
    },
    code_review_rate_limit: {
      primary_window: { used_percent: 5, limit_window_seconds: 604800, reset_after_seconds: 200000 },
    },
  };

  const result = parseCodexApiResponse(response);
  assert.ok(result.usage!.codeReviewLimit);
  assert.equal(result.usage!.codeReviewLimit!.percentageRemaining, 95);
});

test("parseCodexApiResponse maps named additional rate limits and all their windows", () => {
  const response = {
    plan_type: "pro",
    rate_limit: {
      primary_window: { used_percent: 21, limit_window_seconds: 604800, reset_after_seconds: 261224 },
      secondary_window: null,
    },
    additional_rate_limits: [
      {
        limit_name: "GPT-5.3-Codex-Spark",
        metered_feature: "codex_bengalfox",
        rate_limit: {
          primary_window: {
            used_percent: 0,
            limit_window_seconds: 604800,
            reset_after_seconds: 604800,
          },
          secondary_window: {
            used_percent: 25,
            limit_window_seconds: 18000,
            reset_after_seconds: 9000,
          },
        },
      },
    ],
  };

  const result = parseCodexApiResponse(response);

  assert.equal(result.error, null);
  const limits = result.usage!.additionalRateLimits!;
  // Each window also records when it resets, so a cached result keeps counting down.
  for (const window of limits.flatMap((limit) => limit.windows)) {
    assert.ok(Math.abs(window.resetsAt! - (Date.now() + window.resetsInSeconds * 1000)) < 5000);
    delete window.resetsAt;
  }
  assert.deepEqual(limits, [
    {
      name: "GPT-5.3-Codex-Spark",
      meteredFeature: "codex_bengalfox",
      windows: [
        { percentageRemaining: 100, resetsInSeconds: 604800, limitWindowSeconds: 604800 },
        { percentageRemaining: 75, resetsInSeconds: 9000, limitWindowSeconds: 18000 },
      ],
    },
  ]);
});

test("parseCodexApiResponse ignores malformed additional rate limits without rejecting the main usage", () => {
  const result = parseCodexApiResponse({
    ...PLUS_RESPONSE,
    additional_rate_limits: [
      null,
      { limit_name: "", rate_limit: { primary_window: { used_percent: 0, limit_window_seconds: 604800 } } },
      { limit_name: "Missing Windows", rate_limit: { primary_window: null, secondary_window: null } },
      { limit_name: "Malformed Window", rate_limit: { primary_window: { used_percent: "zero" } } },
    ],
  });

  assert.equal(result.error, null);
  assert.deepEqual(result.usage!.additionalRateLimits, []);
});

test("parseCodexApiResponse routes a single short window to fiveHourLimit only", () => {
  const onlyFiveHour = {
    plan_type: "free",
    rate_limit: {
      primary_window: { used_percent: 40, limit_window_seconds: 18000, reset_after_seconds: 5000 },
      secondary_window: null,
    },
  };

  const result = parseCodexApiResponse(onlyFiveHour);
  assert.equal(result.error, null);
  assert.ok(result.usage!.fiveHourLimit, "single short window must classify as 5h");
  assert.equal(result.usage!.weeklyLimit, undefined, "single short window must not be labeled weekly");
  assert.equal(result.usage!.fiveHourLimit!.limitWindowSeconds, 18000);
});

test("parseCodexApiResponse routes a single weekly window to weeklyLimit only", () => {
  const onlyWeekly = {
    plan_type: "plus",
    rate_limit: {
      primary_window: { used_percent: 5, limit_window_seconds: 604800, reset_after_seconds: 100000 },
      secondary_window: null,
    },
  };

  const result = parseCodexApiResponse(onlyWeekly);
  assert.equal(result.error, null);
  assert.equal(result.usage!.fiveHourLimit, undefined);
  assert.ok(result.usage!.weeklyLimit);
  assert.equal(result.usage!.weeklyLimit!.limitWindowSeconds, 604800);
});

test("parseCodexApiResponse returns parse_error when both windows are missing", () => {
  const result = parseCodexApiResponse({ plan_type: "free", rate_limit: {} });
  assert.equal(result.usage, null);
  assert.ok(result.error);
  assert.equal(result.error!.type, "parse_error");
});

test("parseCodexApiResponse returns parse_error on non-object data", () => {
  const result = parseCodexApiResponse(null);
  assert.equal(result.usage, null);
  assert.equal(result.error!.type, "parse_error");
});

test("Codex profile parsers extract trimmed user and display names", () => {
  assert.equal(parseCodexUserId({ user_id: "  user-123  " }), "user-123");
  assert.equal(parseCodexDisplayName({ display_name: "  Ada Lovelace  " }), "Ada Lovelace");
  assert.equal(parseCodexUserId({ user_id: "" }), null);
  assert.equal(parseCodexDisplayName({ display_name: 123 }), null);
});

test("fetchCodexDisplayName follows settings user_id to the Calpico profile with account scope", async () => {
  const requests: Array<{ url: string; accountId?: string }> = [];
  const displayName = await fetchCodexDisplayName("token", "acct-work", async (options) => {
    requests.push({ url: options.url, accountId: options.headers?.["ChatGPT-Account-ID"] });
    if (options.url.endsWith("/wham/settings/user")) {
      return { data: { user_id: "user/123" }, error: null };
    }
    return { data: { display_name: "Ada Lovelace" }, error: null };
  });

  assert.equal(displayName, "Ada Lovelace");
  assert.deepEqual(requests, [
    { url: "https://chatgpt.com/backend-api/wham/settings/user", accountId: "acct-work" },
    {
      url: "https://chatgpt.com/backend-api/calpico/chatgpt/profile/user%2F123",
      accountId: "acct-work",
    },
  ]);
});

test("parseCodexTokenHistory sums text tokens into today, yesterday and the last 30 UTC days", async () => {
  const { parseCodexTokenHistory } = await import("./fetcher.ts");
  const now = new Date("2026-12-14T03:00:00Z");
  const history = parseCodexTokenHistory(
    {
      data: [
        { date: "2026-12-14", totals: { turns: 3, text_total_tokens: 1_000 } },
        { date: "2026-12-14", totals: { turns: 1, text_total_tokens: 500 } },
        { date: "2026-12-13", totals: { turns: 9, text_total_tokens: 20_000 } },
        { date: "2026-11-15", totals: { turns: 2, text_total_tokens: 7 } },
        { date: "2026-11-14", totals: { turns: 2, text_total_tokens: 1_000_000 } },
        { date: "2026-12-10", totals: { turns: 2 } },
      ],
    },
    now,
  );
  assert.deepEqual(history, {
    day: "2026-12-14",
    today: 1_500,
    yesterday: 20_000,
    last30Days: 21_507,
    daily: { "2026-12-14": 1500, "2026-12-13": 20000, "2026-11-15": 7, "2026-12-10": 0 },
  });
  assert.equal(parseCodexTokenHistory({ data: [{ date: "2026-12-14" }] }, now), null);
  assert.equal(parseCodexTokenHistory({}, now), null);
});

test("parseCodexTokenEmail reads the profile email claim", async () => {
  const { parseCodexTokenEmail } = await import("./fetcher.ts");
  const payload = Buffer.from(
    JSON.stringify({ "https://api.openai.com/profile": { email: "dev@example.com" } }),
  ).toString("base64url");
  assert.equal(parseCodexTokenEmail(`h.${payload}.s`), "dev@example.com");
  assert.equal(parseCodexTokenEmail("not-a-jwt"), null);
});

test("parseCodexApiResponse rejects a main window without a usable percentage and clamps over 100%", () => {
  const window = (used: unknown, seconds: number) => ({ used_percent: used, limit_window_seconds: seconds });
  const missing = parseCodexApiResponse({ rate_limit: { primary_window: window(undefined, 18000) } });
  assert.equal(missing.usage, null);
  const over = parseCodexApiResponse({
    rate_limit: { primary_window: window(140, 18000), secondary_window: window(10, 604800) },
  });
  assert.equal(over.usage!.fiveHourLimit!.percentageRemaining, 0);
  assert.equal(over.usage!.weeklyLimit!.percentageRemaining, 90);
});

function jwt(payload: Record<string, unknown>): string {
  return `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
}

const NOW = Date.parse("2026-12-17T12:00:00Z");
const LIVE_TOKEN = jwt({ exp: NOW / 1000 + 3600, n: 1 });
const RENEWED_TOKEN = jwt({ exp: NOW / 1000 + 7200, n: 2 });
const EXPIRED_TOKEN = jwt({ exp: NOW / 1000 - 60 });

test("parseCodexApiResponse prefers the absolute reset_at over reset_after_seconds", () => {
  const resetAt = Math.floor(Date.now() / 1000) + 3600;
  const result = parseCodexApiResponse({
    rate_limit: {
      primary_window: { used_percent: 10, limit_window_seconds: 18000, reset_after_seconds: 60, reset_at: resetAt },
      secondary_window: { used_percent: 10, limit_window_seconds: 604800, reset_after_seconds: 120 },
    },
  });
  const fiveHour = result.usage!.fiveHourLimit!;
  assert.equal(fiveHour.resetsAt, resetAt * 1000);
  assert.ok(Math.abs(fiveHour.resetsInSeconds - 3600) <= 2);
  assert.ok(Math.abs(result.usage!.weeklyLimit!.resetsInSeconds - 120) <= 1);
});

test("parseCodexApiResponse takes the limit-reset count from the usage body", () => {
  const withCount = parseCodexApiResponse({ ...PLUS_RESPONSE, rate_limit_reset_credits: { available_count: 3 } });
  assert.deepEqual(withCount.usage!.resetCredits, { availableCount: 3, expiresAtList: [] });
  for (const rate_limit_reset_credits of [undefined, { available_count: null }, { available_count: -1 }]) {
    assert.equal(parseCodexApiResponse({ ...PLUS_RESPONSE, rate_limit_reset_credits }).usage!.resetCredits, undefined);
  }
});

test("parseCodexResetCredits keeps live available expiries in order", async () => {
  const { parseCodexResetCredits } = await import("./fetcher.ts");
  const later = "2026-12-20T00:00:00.000Z";
  const sooner = "2026-12-18T00:00:00.000Z";
  assert.deepEqual(
    parseCodexResetCredits(
      {
        available_count: 2,
        credits: [
          { status: "available", expires_at: later },
          { status: "used", expires_at: sooner },
          { expires_at: Date.parse(sooner) / 1000 },
          { status: "available", expires_at: "2026-12-01T00:00:00Z" },
        ],
      },
      NOW,
    ),
    { availableCount: 2, expiresAtList: [sooner, later] },
  );
  assert.equal(parseCodexResetCredits({ credits: [] }, NOW), null);
});

test("mergeCodexResetCredits uses the hourly expiries only while its count matches the live one", async () => {
  const { mergeCodexResetCredits } = await import("./fetcher.ts");
  const hourly = { availableCount: 2, expiresAtList: ["2026-12-18T00:00:00.000Z", "2026-12-19T00:00:00.000Z"] };
  assert.deepEqual(mergeCodexResetCredits({ availableCount: 2, expiresAtList: [] }, hourly), hourly);
  assert.deepEqual(mergeCodexResetCredits({ availableCount: 1, expiresAtList: [] }, hourly), {
    availableCount: 1,
    expiresAtList: [],
  });
  assert.deepEqual(mergeCodexResetCredits({ availableCount: 0, expiresAtList: [] }, hourly), {
    availableCount: 0,
    expiresAtList: [],
  });
  assert.deepEqual(mergeCodexResetCredits(undefined, hourly), hourly);
  assert.equal(mergeCodexResetCredits(undefined, undefined), undefined);
});

test("isCodexTokenExpired and pickRenewedCodexToken decide when a re-read token is worth a retry", async () => {
  const { isCodexTokenExpired, pickRenewedCodexToken } = await import("./fetcher.ts");
  assert.equal(isCodexTokenExpired(EXPIRED_TOKEN, NOW), true);
  assert.equal(isCodexTokenExpired(LIVE_TOKEN, NOW), false);
  assert.equal(isCodexTokenExpired("opaque-token", NOW), false);
  assert.equal(pickRenewedCodexToken(EXPIRED_TOKEN, RENEWED_TOKEN, NOW), RENEWED_TOKEN);
  assert.equal(pickRenewedCodexToken(EXPIRED_TOKEN, EXPIRED_TOKEN, NOW), null);
  assert.equal(pickRenewedCodexToken(LIVE_TOKEN, jwt({ exp: NOW / 1000 - 1, n: 3 }), NOW), null);
  assert.equal(pickRenewedCodexToken(LIVE_TOKEN, null, NOW), null);
});

function fakeRequest(statusFor: (token: string) => number, seen: string[]): typeof httpFetch {
  return async (options) => {
    seen.push(options.token ?? "");
    const status = statusFor(options.token ?? "");
    if (status === 200) return { data: PLUS_RESPONSE, error: null, status };
    if (status === 401)
      return { data: null, error: { type: "unauthorized", message: options.unauthorizedMessage! }, status };
    if (status === 403)
      return { data: null, error: { type: "unauthorized", message: options.forbiddenMessage! }, status };
    return { data: null, error: { type: "server_error", message: "down" }, status };
  };
}

test("fetchCodexUsage makes one request and re-reads auth.json only for an expired token", async () => {
  const { fetchCodexUsage } = await import("./fetcher.ts");
  const seen: string[] = [];
  let reloads = 0;
  const live = await fetchCodexUsage(LIVE_TOKEN, "acct", {
    request: fakeRequest(() => 200, seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: "acct", token: (reloads++, RENEWED_TOKEN) }),
    now: () => NOW,
  });
  assert.equal(live.error, null);
  assert.deepEqual(seen, [LIVE_TOKEN]);
  assert.equal(reloads, 0);

  seen.length = 0;
  const renewed = await fetchCodexUsage(EXPIRED_TOKEN, "acct", {
    request: fakeRequest(() => 200, seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: "acct", token: RENEWED_TOKEN }),
    now: () => NOW,
  });
  assert.equal(renewed.error, null);
  assert.deepEqual(seen, [RENEWED_TOKEN]);

  seen.length = 0;
  const stale = await fetchCodexUsage(EXPIRED_TOKEN, "acct", {
    request: fakeRequest(() => 200, seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: "acct", token: EXPIRED_TOKEN }),
    now: () => NOW,
  });
  assert.deepEqual(seen, []);
  assert.deepEqual(stale.error, {
    type: "unauthorized",
    message: "Codex sign-in expired. Run `codex` to renew it.",
    hint: "After signing in, press ⌘R to check again.",
  });
});

test("fetchCodexUsage retries a 401 once with a renewed token and maps 403 to a rejected sign-in", async () => {
  const { fetchCodexUsage } = await import("./fetcher.ts");
  const seen: string[] = [];
  let reloads = 0;
  const retried = await fetchCodexUsage(LIVE_TOKEN, null, {
    request: fakeRequest((token) => (token === RENEWED_TOKEN ? 200 : 401), seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: null, token: (reloads++, RENEWED_TOKEN) }),
    now: () => NOW,
  });
  assert.equal(retried.error, null);
  assert.deepEqual(seen, [LIVE_TOKEN, RENEWED_TOKEN]);
  assert.equal(reloads, 1);

  seen.length = 0;
  const unchanged = await fetchCodexUsage(LIVE_TOKEN, null, {
    request: fakeRequest(() => 401, seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: null, token: LIVE_TOKEN }),
    now: () => NOW,
  });
  assert.deepEqual(seen, [LIVE_TOKEN]);
  assert.equal(unchanged.error?.message, "Codex sign-in expired. Run `codex` to renew it.");
  assert.equal(unchanged.error?.hint, "After signing in, press ⌘R to check again.");

  seen.length = 0;
  const forbidden = await fetchCodexUsage(LIVE_TOKEN, null, {
    request: fakeRequest(() => 403, seen),
    userId: "same",
    reloadAccount: () => ({ userId: "same", accountId: null, token: RENEWED_TOKEN }),
    now: () => NOW,
  });
  assert.deepEqual(seen, [LIVE_TOKEN]);
  assert.deepEqual(forbidden.error, {
    type: "unauthorized",
    message: "Codex rejected the sign-in. Run `codex login` to sign in again.",
    hint: "After signing in, press ⌘R to check again.",
  });

  const down = await fetchCodexUsage(LIVE_TOKEN, null, { request: fakeRequest(() => 503, []), now: () => NOW });
  assert.equal(down.error?.type, "server_error");
});

test("fetchCodexHourlyReads reads the reset list and display name with account scope", async () => {
  const { fetchCodexHourlyReads } = await import("./fetcher.ts");
  const urls: string[] = [];
  const reads = await fetchCodexHourlyReads("token", "acct", async (options) => {
    urls.push(options.url);
    if (options.url.endsWith("/rate-limit-reset-credits"))
      return { data: { available_count: 0, credits: [] }, error: null };
    if (options.url.endsWith("/wham/settings/user")) return { data: { user_id: "u1" }, error: null };
    return { data: { display_name: "Ada" }, error: null };
  });
  assert.deepEqual(reads, { resetCredits: { availableCount: 0, expiresAtList: [] }, displayName: "Ada" });
  assert.equal(urls.length, 3);
});

test("a 401 cannot pair a different sign-in with the old workspace", async () => {
  const { fetchCodexUsage } = await import("./fetcher.ts");
  for (const next of [
    { userId: "other", accountId: "team" },
    { userId: "same", accountId: "other" },
    { userId: null, accountId: "team" },
  ]) {
    const seen: string[] = [];
    const result = await fetchCodexUsage(LIVE_TOKEN, "team", {
      userId: "same",
      reloadAccount: () => ({ ...next, token: RENEWED_TOKEN }),
      request: fakeRequest(() => 401, seen),
      now: () => NOW,
    });
    assert.equal(result.error?.type, "unauthorized");
    assert.deepEqual(seen, [LIVE_TOKEN]);
  }
});

const assert = require("node:assert/strict");
const { test } = require("node:test");
const loadSource = require("./load-source.cjs");
const mocks = { "@raycast/api": {} };
const { fetchUserBudget } = loadSource("src/lib/litellm.ts", mocks);
const { budgetPercentage, monthlyLimit, describeBudget } = loadSource("src/lib/budget.ts", mocks);
const config = { baseUrl: "https://gateway.example", apiKey: "test-key" };
const budget = { maxBudget: 1200, spend: 600, duration: "1mo", resetAt: "2026-10-01T00:00:00Z" };

test("user budget uses the configured key and only retains budget fields", async (t) => {
  t.mock.method(global, "fetch", async (url, options) => {
    assert.equal(url, `${config.baseUrl}/user/info`);
    assert.equal(options.headers.Authorization, `Bearer ${config.apiKey}`);
    return Response.json({
      user_info: { max_budget: 1200, spend: 600, budget_duration: "1mo", budget_reset_at: budget.resetAt },
      keys: [{ token: "not-to-be-cached", max_budget: 25 }],
    });
  });
  assert.deepEqual(await fetchUserBudget(config), budget);
});

test("monthly progress uses fresh activity rather than the cached spend counter", () => {
  assert.equal(budgetPercentage(864, monthlyLimit(budget)), 72);
  const display = describeBudget(budget, 864, Date.now(), false);
  assert.equal(display.amount, "$864.00 / $1200.00");
  assert.match(display.detail, /\$336\.00 remaining/);
  assert.match(display.tooltip, /Month-to-date activity/);
});

test("missing and zero limits, overspend, and non-monthly budgets are explicit", () => {
  assert.equal(budgetPercentage(0, 0), undefined);
  assert.equal(budgetPercentage(50, null), undefined);
  assert.equal(budgetPercentage(undefined, 1200), undefined);
  assert.equal(describeBudget({ ...budget, maxBudget: null }, 0).amount, "No user limit set");
  assert.equal(describeBudget({ ...budget, maxBudget: 0 }, 0).amount, "$0.00 / $0.00");
  assert.equal(budgetPercentage(1320, 1200), 110);
  assert.match(describeBudget(budget, 1320).detail, /\$120\.00 over budget/);

  const weekly = { ...budget, duration: "7d" };
  assert.equal(monthlyLimit(weekly), undefined);
  const snapshot = describeBudget(weekly, 864, Date.now(), false);
  assert.equal(snapshot.title, "Budget (7d)");
  assert.equal(snapshot.amount, "$600.00 / $1200.00");
  assert.match(snapshot.detail, /Spend as of/);
});

test("budget failures identify cached or unavailable data", () => {
  const error = new Error("Unauthorized");
  assert.equal(describeBudget(undefined, 100, undefined, false, error).amount, "Unavailable");
  const stale = describeBudget(budget, 864, Date.now(), true, error);
  assert.equal(stale.amount, "$864.00 / $1200.00");
  assert.match(stale.detail, /Cached budget/);
  assert.match(stale.tooltip, /Unauthorized/);
  assert.doesNotMatch(describeBudget({ ...budget, resetAt: "invalid" }, 100).detail, /Invalid Date/);
});

test("a missing user object or invalid amount is an error, not a cached zero budget", async (t) => {
  const responses = [{}, { user_info: { max_budget: "1200" } }, { user_info: { max_budget: -1 } }];
  t.mock.method(global, "fetch", async () => Response.json(responses.shift()));
  for (let i = 0; i < 3; i++) await assert.rejects(fetchUserBudget(config));
});

test("month summary splits today's totals from the month-to-date totals", () => {
  const { summarizeMonth } = loadSource("src/lib/litellm.ts", mocks);
  const row = (date, spend) => ({ date, metrics: { spend, prompt_tokens: 10, completion_tokens: 5, api_requests: 1 } });
  const { today, month } = summarizeMonth(
    [row("2026-12-01", 1), row("2026-12-14", 2), row("2026-12-14", 3)],
    "2026-12-14",
  );
  assert.deepEqual(today, { spend: 5, totalTokens: 30, apiRequests: 2 });
  assert.deepEqual(month, { spend: 6, totalTokens: 45, apiRequests: 3 });
});

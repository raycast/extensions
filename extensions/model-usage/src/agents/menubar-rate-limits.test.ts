import assert from "node:assert/strict";
import test from "node:test";

import {
  formatMenuBarRateWindow,
  getCardMenuContent,
  getClaudeMenuBarRateLimits,
  getCodexMenuBarRateLimits,
  getMenuBarRateLimitContent,
  getMenuBarAgent,
  headlineReset,
} from "./menubar-rate-limits.ts";
import type { ClaudeUsage } from "../claude/types.ts";
import { effectiveRemainingPercent } from "../codex/effective-remaining.ts";
import type { CodexUsage } from "../codex/types.ts";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const inHours = (hours: number) => new Date(NOW + hours * 3600_000).toISOString();

const claudeUsage: ClaudeUsage = {
  plan: "Claude Max",
  fiveHour: { percentageRemaining: 95, resetsIn: "2h 55m", resetsAt: inHours(3) },
  sevenDay: { percentageRemaining: 98, resetsIn: "2d 22h" },
  modelWindows: { fable: { percentageRemaining: 40, resetsIn: "2d 22h" } },
  extraUsage: null,
  identity: null,
};
const codexUsage: CodexUsage = {
  account: "Pro 5x",
  fiveHourLimit: { percentageRemaining: 95, resetsInSeconds: 10500, limitWindowSeconds: 18000 },
  weeklyLimit: { percentageRemaining: 98, resetsInSeconds: 252000, limitWindowSeconds: 604800 },
  credits: { hasCredits: false, unlimited: false, balance: "0" },
};

test("Claude rows match its card: Session, Weekly, then model windows", () => {
  const limits = getClaudeMenuBarRateLimits(claudeUsage, "alex@example.com", NOW);
  assert.deepEqual(limits, {
    account: "alex@example.com",
    plan: "Claude Max",
    windows: [
      // Counted down from resetsAt now, not the text stored when the usage was fetched.
      { label: "Session", percentageRemaining: 95, resetsIn: "3h" },
      { label: "Weekly", percentageRemaining: 98, resetsIn: "2d 22h" },
      { label: "Fable", percentageRemaining: 40, resetsIn: "2d 22h" },
    ],
    limitResets: undefined,
  });
  assert.deepEqual(getClaudeMenuBarRateLimits(null), { windows: [] });
});

test("Codex rows use Session and Weekly and format reset seconds", () => {
  const limits = getCodexMenuBarRateLimits(codexUsage, undefined, NOW);
  assert.equal(limits.plan, "Pro 5x");
  assert.deepEqual(limits.windows, [
    { label: "Session", percentageRemaining: 95, resetsIn: "2h 55m" },
    { label: "Weekly", percentageRemaining: 98, resetsIn: "2d 22h" },
  ]);
  for (const seconds of [0, -1, NaN, Infinity]) {
    const [session] = getCodexMenuBarRateLimits({
      ...codexUsage,
      fiveHourLimit: { ...codexUsage.fiveHourLimit!, resetsInSeconds: seconds },
    }).windows;
    assert.equal(session.resetsIn, Number.isFinite(seconds) ? "now" : null);
  }
});

test("Codex shows Code Review and its reset when it drives the main badge", () => {
  const usage = {
    ...codexUsage,
    fiveHourLimit: { ...codexUsage.fiveHourLimit!, percentageRemaining: 15.4 },
    codeReviewLimit: { percentageRemaining: 15, resetsAt: NOW + 3600_000, limitWindowSeconds: 86400 },
  };
  const limits = getCodexMenuBarRateLimits(usage, undefined, NOW);
  const remaining = effectiveRemainingPercent(usage);
  const quotas = limits.windows.map((window) => ({ remaining: window.percentageRemaining, reset: window.resetsIn }));
  for (const mode of ["remaining", "used"] as const) {
    const value = mode === "used" ? "85%" : "15%";
    const { rows } = getMenuBarRateLimitContent(limits, mode, false, null);
    assert.deepEqual(rows[2], { title: "Code Review", subtitle: `${value} · 1h`, percentageRemaining: remaining });
    assert.equal(headlineReset(quotas, value, mode), "1h");
  }
});

test("a window row shows the percentage in the display mode, then the reset", () => {
  const window = { label: "Session", percentageRemaining: 95, resetsIn: "2h 55m" };
  assert.deepEqual(formatMenuBarRateWindow(window, "remaining"), {
    title: "Session",
    subtitle: "95% · 2h 55m",
    percentageRemaining: 95,
  });
  assert.equal(formatMenuBarRateWindow(window, "used").subtitle, "5% · 2h 55m");
  assert.equal(formatMenuBarRateWindow({ ...window, resetsIn: null }, "remaining").subtitle, "95%");
  assert.equal(formatMenuBarRateWindow({ ...window, percentageRemaining: 120 }, "remaining").subtitle, "100% · 2h 55m");
  assert.equal(formatMenuBarRateWindow({ ...window, percentageRemaining: 66.6 }, "used").subtitle, "33.4% · 2h 55m");
  for (const percentageRemaining of [NaN, Infinity]) {
    assert.deepEqual(formatMenuBarRateWindow({ ...window, percentageRemaining }, "used"), {
      title: "Session",
      subtitle: "Unavailable",
    });
  }
});

test("Limit resets follow the quota rows with the count and the soonest expiry, toned like the card", () => {
  const limits = getClaudeMenuBarRateLimits(
    { ...claudeUsage, limitResets: [inHours(38), inHours(300), inHours(-1)] },
    undefined,
    NOW,
  );
  const rows = getMenuBarRateLimitContent(limits, "remaining", false, null).rows;
  assert.deepEqual(rows.at(-1), {
    title: "Limit resets",
    subtitle: "2 available · 1d 14h",
    tone: "critical",
  });
  const codex = getCodexMenuBarRateLimits(
    { ...codexUsage, resetCredits: { availableCount: 1, expiresAtList: [inHours(291)] } },
    undefined,
    NOW,
  );
  assert.equal(getMenuBarRateLimitContent(codex, "remaining", false, null).rows.at(-1)?.tone, undefined);
});

test("the heading is the account and plan, or the display mode without them", () => {
  const withAccount = getClaudeMenuBarRateLimits(claudeUsage, "alex@example.com", NOW);
  assert.equal(
    getMenuBarRateLimitContent(withAccount, "remaining", false, null).title,
    "alex@example.com · Claude Max",
  );
  assert.equal(getMenuBarRateLimitContent({ windows: [] }, "remaining", false, null).title, "Quota remaining");
  assert.equal(getMenuBarRateLimitContent({ windows: [] }, "used", false, null).title, "Quota used");
});

test("loading beats errors, errors beat data, and empty data says so", () => {
  const limits = getClaudeMenuBarRateLimits(claudeUsage, undefined, NOW);
  const content = (loading: boolean, error: string | null, l = limits) =>
    getMenuBarRateLimitContent(l, "remaining", loading, error);
  assert.deepEqual([content(true, "boom").status, content(true, "boom").rows], ["loading", [{ title: "Loading…" }]]);
  assert.deepEqual(
    [content(false, "boom").status, content(false, "boom").rows],
    ["error", [{ title: "Usage unavailable" }]],
  );
  assert.equal(content(false, null).status, "ready");
  assert.deepEqual(
    [content(false, null, { windows: [] }).status, content(false, null, { windows: [] }).rows],
    ["empty", [{ title: "No limits reported" }]],
  );
});

test("other agents' submenus follow their card rows", () => {
  const content = getCardMenuContent({
    account: "alex@example.com",
    badge: "Google AI Pro",
    sections: [
      [
        { label: "Gemini 5h", value: "95%", meta: "38m", bar: { fill: 95, remaining: 95 } },
        { label: "Other Weekly", value: "15%", bar: { fill: 15, remaining: 15 } },
        { label: "Limit Resets", value: "2 available", meta: "1d 14h", tone: "critical" },
      ],
      [{ label: "Last 30 Days", value: "1.1B tokens" }],
    ],
  });
  assert.equal(content.title, "alex@example.com · Google AI Pro");
  assert.deepEqual(content.rows, [
    { title: "Gemini 5h", subtitle: "95% · 38m", percentageRemaining: 95 },
    { title: "Other Weekly", subtitle: "15%", percentageRemaining: 15 },
    { title: "Limit resets", subtitle: "2 available · 1d 14h", tone: "critical" },
    { title: "Last 30 days", subtitle: "1.1B tokens" },
  ]);
  assert.equal(getCardMenuContent({ sections: [] }).title, undefined);
});

test("the menu bar item shows the chosen agent's first account with usage", () => {
  const agents = [
    { providerId: "muse", active: false, text: "Set Up" },
    { providerId: "claude", active: true, text: "79%" },
    { providerId: "claude", active: true, text: "12%" },
    { providerId: "cursor", active: true, text: "Auto 80%  API 60%" },
    { providerId: "openrouter", active: true, text: "$4.20" },
  ];
  assert.deepEqual(getMenuBarAgent(agents, "claude"), { providerId: "claude", value: "79%" });
  assert.deepEqual(getMenuBarAgent(agents, "cursor"), { providerId: "cursor", value: "80%" });
  assert.deepEqual(getMenuBarAgent(agents, "openrouter"), { providerId: "openrouter", value: "$4.20" });
  assert.equal(getMenuBarAgent(agents, "muse"), undefined);
});

test("an agent row's reset belongs to the quota its percentage shows", () => {
  const quotas = [
    { remaining: 93, reset: "4h 43m" },
    { remaining: 75, reset: "1d 13h" },
    { remaining: 100, reset: "1d 13h" },
  ];
  assert.equal(headlineReset(quotas, "93%", "remaining"), "4h 43m");
  assert.equal(headlineReset(quotas, "25%", "used"), "1d 13h");
  assert.equal(headlineReset(quotas, "Auto 80%  API 60%", "remaining"), "4h 43m");
  assert.equal(headlineReset([{ remaining: 50, reset: "—" }], "50%", "remaining"), undefined);
  assert.equal(headlineReset([], "50%", "remaining"), undefined);
});

test("Codex keeps the live grant count even without usable dates and omits unknown resets", async () => {
  const { parseCodexApiResponse } = await import("../codex/parser.ts");
  const { usage } = parseCodexApiResponse({
    rate_limit: { primary_window: { limit_window_seconds: 604800, used_percent: 60 } },
    rate_limit_reset_credits: { available_count: 2, credits: [{ expires_at: 1e20 }] },
  });
  assert.ok(usage);
  const menu = getCodexMenuBarRateLimits(usage);
  assert.equal(menu.limitResets?.count, 2);
  assert.equal(menu.limitResets?.expiresIn, undefined);
  assert.equal(menu.windows[0].resetsIn, null);
});

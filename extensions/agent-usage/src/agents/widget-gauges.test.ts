import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import type { AgentId } from "./types.ts";
import { buildCodexAccountCandidates, codexAccountKey, resolveCodexAccountKey } from "../codex/accounts.ts";
import {
  AUTOMATIC_ACCOUNT,
  duplicateWidgetPin,
  parseWidgetAccountSelections,
  resolveWidgetSlots,
  widgetAccountLabels,
} from "./widget-config.ts";
import { buildWidgetGauges } from "./widget-gauges.ts";
import type { WidgetAgentReading, WidgetDisplayOptions } from "./widget-gauges.ts";
import { WIDGET_ICONS } from "./widget-icon.ts";

/** Stand-ins for Raycast's Color values, which only exist inside the app. */
const COLORS = { SecondaryText: "secondary", Yellow: "yellow", Red: "red", Green: "green" };
const WIDGET_GREEN = COLORS.Green;
const WIDGET_YELLOW = COLORS.Yellow;
const WIDGET_RED = COLORS.Red;
const WIDGET_OUTLINE_COLOR = COLORS.SecondaryText;
import { buildWidgetAgentDropdownData } from "./widget-metrics.ts";

const NOW = Date.UTC(2026, 11, 10, 12, 0, 0);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const claude: WidgetAgentReading = {
  id: "claude",
  name: "Claude",
  remaining: 15,
  text: "15%",
  windows: [
    { key: "5h", label: "5h", remaining: 80, resetsAt: NOW + 2 * HOUR + 10 * MINUTE },
    { key: "week", label: "Week", remaining: 15, resetsAt: NOW + 76 * HOUR },
  ],
};

const cursor: WidgetAgentReading = {
  id: "cursor",
  name: "Cursor",
  remaining: null,
  text: "Auto 40%  API 60%",
  windows: [
    { key: "auto", label: "Auto", remaining: 40 },
    { key: "api", label: "API", remaining: 60 },
  ],
};

const openrouter: WidgetAgentReading = {
  id: "openrouter",
  name: "OpenRouter",
  remaining: null,
  text: "$4.20",
  windows: [],
  detail: "Credits: $4.20",
};

const readings = new Map<AgentId, WidgetAgentReading>([
  ["claude", claude],
  ["cursor", cursor],
  ["openrouter", openrouter],
]);

const base: WidgetDisplayOptions = { mode: "used", showName: true, showReset: false, now: NOW, colors: COLORS };

test("a headline slot shows the tightest limit with the name as grey subtitle", () => {
  const [gauge] = buildWidgetGauges([{ agentId: "claude", metric: "headline" }], readings, base);
  assert.equal(gauge.id, "claude");
  assert.equal(gauge.value, "85% used");
  assert.equal(gauge.fraction, 0.85);
  assert.equal(gauge.color, WIDGET_RED);
  // The logo is always drawn in the gauge's own color, never in a static brand color.
  assert.deepEqual(gauge.icon, { source: WIDGET_ICONS.claude, tintColor: WIDGET_RED });
  assert.equal(gauge.subtitle, "Claude");
  assert.match(gauge.tooltip, /Resets in 3d 4h/);
  assert.match(gauge.tooltip, /5h: 20% used$/m);
});

test("each slot can track a different metric of the same agent", () => {
  const gauges = buildWidgetGauges(
    [
      { agentId: "claude", metric: "5h" },
      { agentId: "claude", metric: "week" },
    ],
    readings,
    { ...base, mode: "remaining", showReset: true },
  );
  assert.deepEqual(
    gauges.map((g) => [g.id, g.value, g.subtitle, g.color]),
    [
      ["claude-5h", "80% left", "Claude 5h · ↻ 2h 10m", WIDGET_GREEN],
      ["claude-week", "15% left", "Claude Week · ↻ 3d 4h", WIDGET_RED],
    ],
  );
});

test("the tightest limit is the lowest window, even when the accessory prefers another quota", () => {
  // Gemini's accessory reports Pro; Flash is exhausted.
  const gemini: WidgetAgentReading = {
    id: "gemini",
    name: "Gemini",
    remaining: 90,
    text: "90%",
    windows: [
      { key: "pro", label: "Pro", remaining: 90, resetsAt: NOW + 5 * HOUR },
      { key: "flash", label: "Flash", remaining: 0, resetsAt: NOW + HOUR },
    ],
  };
  const [gauge] = buildWidgetGauges([{ agentId: "gemini", metric: "headline" }], new Map([["gemini", gemini]]), {
    ...base,
    mode: "remaining",
    showReset: true,
  });
  assert.equal(gauge.value, "0% left");
  assert.equal(gauge.color, WIDGET_RED);
  assert.equal(gauge.subtitle, "Gemini · ↻ 1h");
});

test("the tightest limit uses the lowest window when the accessory has no percentage", () => {
  const [gauge] = buildWidgetGauges([{ agentId: "cursor", metric: "headline" }], readings, base);
  assert.equal(gauge.value, "60% used");
  assert.equal(gauge.color, WIDGET_YELLOW);
});

test("a selected quota that isn't reported shows as unavailable instead of another quota", () => {
  const droid: WidgetAgentReading = {
    id: "droid",
    name: "Droid",
    remaining: 75,
    text: "75.0%",
    windows: [{ key: "standard", label: "Standard", remaining: 75 }],
  };
  const [gauge] = buildWidgetGauges([{ agentId: "droid", metric: "premium" }], new Map([["droid", droid]]), base);
  assert.equal(gauge.id, "droid-premium");
  assert.equal(gauge.value, "N/A");
  assert.equal(gauge.fraction, undefined);
  assert.equal(gauge.color, WIDGET_OUTLINE_COLOR);
  assert.equal(gauge.subtitle, "Droid Premium");
  assert.match(gauge.tooltip, /Droid Premium: not reported for this account/);
  assert.match(gauge.tooltip, /Standard: 25% used$/m);
});

test("a selected quota on an agent without usage shows the provider's state", () => {
  const claudeError: WidgetAgentReading = {
    id: "claude",
    name: "Claude",
    remaining: null,
    text: "Token Expired",
    windows: [],
    detail: "Log in again",
  };
  const [gauge] = buildWidgetGauges([{ agentId: "claude", metric: "5h" }], new Map([["claude", claudeError]]), base);
  assert.equal(gauge.value, "Token Expired");
  assert.equal(gauge.subtitle, "Claude 5h");
  assert.match(gauge.tooltip, /Log in again/);
});

test("gauges open the Agent Usage row of the account they show", () => {
  const withAccount = new Map<AgentId, WidgetAgentReading>([["claude", { ...claude, rowId: "claude-work" }]]);
  const [gauge] = buildWidgetGauges([{ agentId: "claude", metric: "5h" }], withAccount, base);
  assert.equal(gauge.detailsId, "claude-work");
  const [single] = buildWidgetGauges([{ agentId: "openrouter", metric: "headline" }], readings, base);
  assert.equal(single.detailsId, "openrouter");
});

test("the same quota can show separate accounts and keep their details links", () => {
  const saved = parseWidgetAccountSelections(
    '[{"agentId":"claude","accountId":"work"},{"agentId":"claude","accountId":"personal"}]',
  );
  const slots = resolveWidgetSlots(["claude:5h", "claude:5h"], ["claude"], () => true, saved);
  const work = { ...claude, rowId: "claude-work", accountLabel: "Renamed" };
  const personal = {
    ...claude,
    rowId: "claude-personal",
    accountLabel: "Personal",
    windows: [{ key: "5h", label: "5h", remaining: 75 }],
  };
  const accounts = new Map([
    ["claude", personal],
    ["claude-personal", personal],
    ["claude-work", work],
  ]);
  const gauges = buildWidgetGauges(slots, accounts, base);
  assert.deepEqual(
    gauges.map(({ detailsId, value, subtitle }) => [detailsId, value, subtitle]),
    [
      ["claude-work", "20% used", "Renamed · 5h"],
      ["claude-personal", "25% used", "Personal · 5h"],
    ],
  );
  assert.equal(new Set(gauges.map((g) => g.id)).size, 2);
  // Changing the second quota in preferences can create a duplicate pin.
  assert.deepEqual(buildWidgetGauges([slots[0], slots[0]], accounts, base), gauges);
  accounts.delete("claude-work");
  assert.deepEqual(buildWidgetGauges(slots, accounts, base), [gauges[1]]);
  accounts.set("claude-backup", { ...work, rowId: "claude-backup", accountLabel: "Backup" });
  assert.deepEqual(
    buildWidgetGauges(slots, accounts, base).map((gauge) => gauge.detailsId),
    ["claude-backup", "claude-personal"],
  );
  accounts.set("claude-work", work);
  assert.deepEqual(buildWidgetGauges(slots, accounts, base), gauges);
});

test("repeated Copilot slots use the first two accounts and leave the Claude slot in place", () => {
  const [work, personal, other] = ["work", "personal", "other"].map((account, index): WidgetAgentReading => ({
    id: "copilot",
    name: "Copilot",
    rowId: `copilot-${account}`,
    accountLabel: account,
    remaining: 90 - index * 10,
    text: "",
    windows: [],
  }));
  const accounts = new Map([
    ["claude", claude],
    ["copilot", work],
    ["copilot-work", work],
    ["copilot-personal", personal],
    ["copilot-other", other],
  ]);
  const values = ["copilot", "copilot", "claude"];
  const order = ["copilot", "claude"] as const;
  const slots = resolveWidgetSlots(values, order, () => true);
  const gauges = buildWidgetGauges(slots, accounts, base);
  assert.deepEqual(
    gauges.map(({ detailsId, value }) => [detailsId, value]),
    [
      ["copilot-work", "10% used"],
      ["copilot-personal", "20% used"],
      ["claude", "85% used"],
    ],
  );

  const pinned = resolveWidgetSlots(values, order, () => true, [undefined, { agentId: "copilot", accountId: "work" }]);
  assert.deepEqual(
    buildWidgetGauges(pinned, accounts, base).map(({ detailsId }) => detailsId),
    ["copilot-personal", "copilot-work", "claude"],
  );

  accounts.delete("copilot-personal");
  accounts.delete("copilot-other");
  assert.deepEqual(
    buildWidgetGauges(slots, accounts, base).map(({ detailsId }) => detailsId),
    ["copilot-work", "claude"],
  );
});

test("a Codex pin follows the login to its stored row after an active account switch", () => {
  const work = {
    id: "codex-active",
    label: "Work",
    userId: "alex",
    accountId: "work",
    token: "original",
    source: "active" as const,
    authFilePath: "auth.json",
  };
  const [original] = buildCodexAccountCandidates([work], []);
  const [active, stored] = buildCodexAccountCandidates(
    [
      { ...work, label: "Personal", accountId: "personal", token: "personal" },
      { ...work, source: "stored", id: "codex-stored", token: "refreshed" },
    ],
    [],
  );
  const labels = widgetAccountLabels(
    [active, stored].map(({ label }) => ({ accountLabel: label, accountDisplayName: "Alex" })),
  );
  assert.deepEqual(labels, ["Personal (Alex)", "Work (Alex)"]);
  const accounts = new Map<string, WidgetAgentReading>();
  for (const [index, account] of [active, stored].entries()) {
    const reading: WidgetAgentReading = {
      id: "codex",
      name: "Codex",
      rowId: `codex-${account.id}`,
      accountLabel: labels[index],
      remaining: index ? 80 : 40,
      text: "",
      windows: [],
    };
    if (!index) accounts.set("codex", reading);
    accounts.set(`codex-${codexAccountKey(account)}`, reading);
  }
  const slots = resolveWidgetSlots(["codex", "codex"], ["codex"], () => true, [
    { agentId: "codex", accountId: codexAccountKey(original) },
  ]);
  const [pinned, automatic] = buildWidgetGauges(slots, accounts, base);
  assert.equal(pinned.detailsId, "codex-codex-stored");
  assert.equal(pinned.subtitle, "Work (Alex)");
  assert.match(pinned.tooltip, /Work \(Alex\): 20% used/);
  assert.equal(automatic.subtitle, "Personal (Alex)");
  accounts.delete(`codex-${codexAccountKey(stored)}`);
  assert.deepEqual(buildWidgetGauges(slots, accounts, base), [automatic]);
  assert.equal(codexAccountKey({ ...original, userId: null, accountId: null }), original.id);
});

test("Codex pins follow a unique account across sources without conflating team members", () => {
  const manual = { id: "manual", label: "Work", accountId: "team", token: "manual-token" };
  const work = { ...manual, id: "active", source: "active" as const, authFilePath: "auth.json", userId: "alex" };
  const original = buildCodexAccountCandidates([work], [manual]).map(codexAccountKey);
  assert.equal(original.length, 1);
  const [personal, configured] = buildCodexAccountCandidates(
    [{ ...work, token: "personal", accountId: "personal" }],
    [manual],
  ).map(codexAccountKey);
  assert.equal(resolveCodexAccountKey(original[0], [personal, configured]), configured);
  assert.equal(resolveCodexAccountKey(configured, original), original[0]);
  assert.equal(resolveCodexAccountKey(manual.id, [personal, configured]), configured);

  const [unknown] = buildCodexAccountCandidates([{ ...work, userId: null }], []).map(codexAccountKey);
  const [other] = buildCodexAccountCandidates([{ ...work, userId: "sam" }], []).map(codexAccountKey);
  assert.equal(resolveCodexAccountKey(unknown, [personal, ...original]), original[0]);
  assert.equal(resolveCodexAccountKey(unknown, [other, ...original]), unknown);
  assert.equal(resolveCodexAccountKey(original[0], [other, ...original]), original[0]);
  assert.equal(resolveCodexAccountKey(original[0], [other]), original[0]);
});

test("a missing pin labels the only remaining account while automatic keeps the provider name", () => {
  const personal = { ...claude, rowId: "claude-personal", accountLabel: "Personal", singleAccount: true };
  const rows = new Map([["claude", personal]]);
  const slot = { agentId: "claude", metric: "5h" } as const;
  const [fallback] = buildWidgetGauges([{ ...slot, accountId: "work" }], rows, base);
  assert.equal(fallback.detailsId, "claude-personal");
  assert.equal(fallback.subtitle, "Personal · 5h");
  assert.match(fallback.tooltip, /Claude 5h · Personal/);
  assert.equal(buildWidgetGauges([slot], rows, base)[0].subtitle, "Claude 5h");
});

test("duplicate pins identify the conflicting slots and allow automatic picks or different quotas", () => {
  const fields = [0, 2].map((index) => ({ index, agentId: "claude" as const, metric: "5h", options: [] }));
  const values = { "account-0": "work", "account-2": "work" };
  assert.match(duplicateWidgetPin(fields, values) ?? "", /Agent 1.*Agent 3/);
  assert.equal(
    duplicateWidgetPin(fields, { "account-0": AUTOMATIC_ACCOUNT, "account-2": AUTOMATIC_ACCOUNT }),
    undefined,
  );
  fields[1].metric = "week";
  assert.equal(duplicateWidgetPin(fields, values), undefined);
});

test("changing a slot's provider or switching to Auto ignores the saved account", () => {
  const account = { agentId: "copilot", accountId: "work" } as const;
  assert.deepEqual(
    resolveWidgetSlots(["codex", "auto"], ["codex", "copilot"], () => true, [account, account]),
    [
      { agentId: "codex", metric: "headline" },
      { agentId: "copilot", metric: "headline" },
    ],
  );
});

test("agents without a percentage show their text without a fraction", () => {
  const [gauge] = buildWidgetGauges([{ agentId: "openrouter", metric: "headline" }], readings, {
    ...base,
    showName: false,
  });
  assert.equal(gauge.value, "$4.20");
  assert.equal(gauge.fraction, undefined);
  assert.equal(gauge.subtitle, undefined);
  assert.equal(gauge.color, WIDGET_OUTLINE_COLOR);
  assert.deepEqual(gauge.icon, { source: WIDGET_ICONS.openrouter, tintColor: WIDGET_OUTLINE_COLOR });
  assert.match(gauge.tooltip, /Credits: \$4\.20/);
});

test("package.json widget agent dropdowns match the metric catalog", () => {
  const pkg = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  const expected = buildWidgetAgentDropdownData();
  const agentPrefs = pkg.widgets.flatMap((w: { preferences: { name: string; data?: unknown }[] }) =>
    w.preferences.filter((p) => /^widgetAgent\d$/.test(p.name)),
  );
  assert.equal(agentPrefs.length, 3);
  for (const pref of agentPrefs) {
    assert.deepEqual(
      pref.data,
      expected,
      `Set the "data" of widgetAgent1..3 in package.json to buildWidgetAgentDropdownData():\n${JSON.stringify(expected, null, 2)}`,
    );
  }
  assert.ok(expected.some((option) => option.value === "mistral:studio"));
});

test("reset countdowns are measured at draw time, so cached readings keep counting down", () => {
  // Fetched with 4 minutes to go; drawn 5 minutes later from the cache.
  const codex: WidgetAgentReading = {
    id: "codex",
    name: "Codex",
    remaining: 40,
    text: "40%",
    windows: [{ key: "5h", label: "5h", remaining: 40, resetsAt: NOW + 4 * MINUTE }],
  };
  const draw = (now: number) =>
    buildWidgetGauges([{ agentId: "codex", metric: "5h" }], new Map([["codex", codex]]), {
      ...base,
      showReset: true,
      now,
    })[0];
  assert.equal(draw(NOW).subtitle, "Codex 5h · ↻ 4m");
  assert.equal(draw(NOW + 2 * MINUTE).subtitle, "Codex 5h · ↻ 2m");
  assert.equal(draw(NOW + 5 * MINUTE).subtitle, "Codex 5h · ↻ now");
  assert.match(draw(NOW + 5 * MINUTE).tooltip, /Resets now/);
});

test("providers hidden in Agent Usage have no details row to open", () => {
  const hidden = new Map<AgentId, WidgetAgentReading>([
    ["claude", { ...claude, rowId: "claude-work", hiddenInList: true }],
  ]);
  const [gauge] = buildWidgetGauges([{ agentId: "claude", metric: "headline" }], hidden, base);
  assert.equal(gauge.detailsId, undefined);
  assert.equal(gauge.value, "85% used");
  assert.match(gauge.tooltip, /Hidden in Agent Usage — turn on "Show Claude"/);
});

test("tooltip window rows name the mode once", () => {
  const gauge = buildWidgetGauges([{ agentId: "claude", metric: "5h" }], readings, base)[0];
  assert.doesNotMatch(gauge.tooltip, /\b(used|left)\s+\1\b/);
  for (const line of gauge.tooltip.split("\n")) {
    assert.doesNotMatch(line, /% (?:used|left)\b.*% (?:used|left)\b/, line);
  }
});

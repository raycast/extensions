import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";

import { getWidgetUsageLevel } from "./widget-colors.ts";
import { DEFAULT_AGENT_ORDER } from "./order.ts";
import { parseWidgetSlot, resolveWidgetFillMode, resolveWidgetSlots } from "./widget-config.ts";
import {
  WIDGET_ICONS,
  formatWidgetPercent,
  getWidgetFillFraction,
  getWidgetUsageColor,
  parseAccessoryRemainingPercent,
} from "./widget-icon.ts";

/** Stand-ins for Raycast's Color values, which only exist inside the app. */
const COLORS = { SecondaryText: "secondary", Yellow: "yellow", Red: "red", Green: "green" };

test("parseAccessoryRemainingPercent reads percent texts and flips used mode", () => {
  assert.equal(parseAccessoryRemainingPercent("42%", "remaining"), 42);
  assert.equal(parseAccessoryRemainingPercent("57.5%", "remaining"), 57.5);
  assert.equal(parseAccessoryRemainingPercent("30%", "used"), 70);
  assert.equal(parseAccessoryRemainingPercent("140%", "remaining"), 100);
});

test("parseAccessoryRemainingPercent ignores balances and states", () => {
  assert.equal(parseAccessoryRemainingPercent("$12.40", "remaining"), null);
  assert.equal(parseAccessoryRemainingPercent("Not Configured", "remaining"), null);
  assert.equal(parseAccessoryRemainingPercent("—", "used"), null);
});

test("fill fraction fills up in used mode and drains in remaining mode", () => {
  assert.equal(getWidgetFillFraction(70, "used"), 0.3);
  assert.equal(getWidgetFillFraction(70, "remaining"), 0.7);
  assert.equal(getWidgetFillFraction(-5, "used"), 1);
});

test("formatWidgetPercent follows the widget mode and names the value", () => {
  assert.equal(formatWidgetPercent(57.6, "remaining"), "58% left");
  assert.equal(formatWidgetPercent(57.6, "used"), "42% used");
  assert.equal(formatWidgetPercent(0, "used"), "100% used");
});

test("usage color goes green → yellow → red as quota is consumed", () => {
  assert.equal(getWidgetUsageColor(80, COLORS), COLORS.Green);
  assert.equal(getWidgetUsageColor(51, COLORS), COLORS.Green);
  assert.equal(getWidgetUsageColor(50, COLORS), COLORS.Yellow);
  assert.equal(getWidgetUsageColor(21, COLORS), COLORS.Yellow);
  assert.equal(getWidgetUsageColor(20, COLORS), COLORS.Red);
  assert.equal(getWidgetUsageColor(0, COLORS), COLORS.Red);
  // Without a reading the icon stays neutral instead of claiming green.
  assert.equal(getWidgetUsageColor(null, COLORS), COLORS.SecondaryText);
});

test("warning levels match the cut-offs the extension uses elsewhere", () => {
  assert.equal(getWidgetUsageLevel(100), "green");
  assert.equal(getWidgetUsageLevel(51), "green");
  assert.equal(getWidgetUsageLevel(50), "yellow");
  assert.equal(getWidgetUsageLevel(21), "yellow");
  assert.equal(getWidgetUsageLevel(20), "red");
});

test("every agent has a provider icon asset", () => {
  for (const id of DEFAULT_AGENT_ORDER) {
    const source = WIDGET_ICONS[id];
    assert.ok(source, `no icon for ${id}`);
    assert.ok(existsSync(new URL(`../../assets/${source}`, import.meta.url)), `missing asset ${source} for ${id}`);
  }
});

test("auto slots fill from visible agents in order and skip explicitly chosen agents", () => {
  const hidden = new Set(["aihubmix", "amp"]);
  const visible = (id: string) => !hidden.has(id);
  const agents = (values: (string | undefined)[]) =>
    resolveWidgetSlots(values, DEFAULT_AGENT_ORDER, visible).map((s) => `${s.agentId}:${s.metric}`);
  assert.deepEqual(agents(["auto", "auto", "auto"]), ["antigravity:headline", "claude:headline", "clinepass:headline"]);
  assert.deepEqual(agents(["auto", "claude:5h", "auto"]), ["antigravity:headline", "claude:5h", "clinepass:headline"]);
  assert.deepEqual(agents(["codex", "none", undefined]), ["codex:headline", "antigravity:headline"]);
});

test("the same agent can fill several slots, including repeated metrics", () => {
  const slots = resolveWidgetSlots(["claude:5h", "claude:week", "claude:5h"], DEFAULT_AGENT_ORDER, () => true);
  assert.deepEqual(slots, [
    { agentId: "claude", metric: "5h" },
    { agentId: "claude", metric: "week" },
    { agentId: "claude", metric: "5h" },
  ]);
});

test("unknown agents are dropped and unknown metrics fall back to the headline", () => {
  assert.equal(parseWidgetSlot("bogus:5h"), null);
  assert.equal(parseWidgetSlot("none"), null);
  assert.equal(parseWidgetSlot(undefined), "auto");
  assert.deepEqual(parseWidgetSlot("mistral:api"), { agentId: "mistral", metric: "api" });
  assert.deepEqual(parseWidgetSlot("mistral:5h"), { agentId: "mistral", metric: "headline" });
});

test("fill mode follows the extension setting unless overridden", () => {
  assert.equal(resolveWidgetFillMode("extension", "remaining"), "remaining");
  assert.equal(resolveWidgetFillMode(undefined, "used"), "used");
  assert.equal(resolveWidgetFillMode("used", "remaining"), "used");
  assert.equal(resolveWidgetFillMode("remaining", "used"), "remaining");
});

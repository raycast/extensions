import assert from "node:assert/strict";
import test from "node:test";

import { parseWidgetSlot, resolveWidgetFillMode, resolveWidgetSlots } from "./widget-config.ts";
import { WIDGET_GLYPHS } from "./widget-glyphs.ts";
import { DEFAULT_AGENT_ORDER } from "./order.ts";
import {
  WIDGET_GREEN,
  WIDGET_OUTLINE_COLOR,
  WIDGET_RED,
  WIDGET_YELLOW,
  buildWidgetIconSvg,
  formatWidgetPercent,
  getWidgetFillFraction,
  getWidgetUsageColor,
  parseAccessoryRemainingPercent,
  toSvgDataUri,
} from "./widget-icon.ts";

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

test("formatWidgetPercent follows the widget mode", () => {
  assert.equal(formatWidgetPercent(57.6, "remaining"), "58%");
  assert.equal(formatWidgetPercent(57.6, "used"), "42%");
});

test("usage color goes green → yellow → red as quota is consumed", () => {
  assert.equal(getWidgetUsageColor(80), WIDGET_GREEN);
  assert.equal(getWidgetUsageColor(50), WIDGET_YELLOW);
  assert.equal(getWidgetUsageColor(21), WIDGET_YELLOW);
  assert.equal(getWidgetUsageColor(20), WIDGET_RED);
  assert.equal(getWidgetUsageColor(0), WIDGET_RED);
});

test("buildWidgetIconSvg draws an outline and a clipped fill level", () => {
  const glyph = { viewBox: "0 4 24 16", paths: [{ d: "M0 4h24v16H0z" }, { d: "M2 6h4v4H2z" }] };
  const svg = buildWidgetIconSvg(glyph, 0.25, WIDGET_RED);
  // 25% of a 16-unit-tall drawing starting at y=4 → level at y=16.
  assert.match(svg, /<clipPath id="level"><rect [^>]*y="16"/);
  assert.match(svg, new RegExp(`fill="${WIDGET_RED}"`));
  assert.match(svg, new RegExp(`stroke="${WIDGET_OUTLINE_COLOR}"`));
  assert.equal((svg.match(/<path /g) ?? []).length, glyph.paths.length * 2);
});

test("buildWidgetIconSvg draws only the outline without a reading or when empty", () => {
  for (const fraction of [null, 0]) {
    const svg = buildWidgetIconSvg(WIDGET_GLYPHS.claude, fraction, WIDGET_GREEN);
    assert.doesNotMatch(svg, /clipPath/);
    assert.equal((svg.match(/<path /g) ?? []).length, WIDGET_GLYPHS.claude.paths.length);
  }
});

test("every agent has a glyph and data URIs are base64 SVG", () => {
  for (const id of DEFAULT_AGENT_ORDER) {
    assert.ok(WIDGET_GLYPHS[id].paths.length > 0, id);
  }
  assert.match(toSvgDataUri("<svg/>"), /^data:image\/svg\+xml;base64,/);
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

test("the same agent can fill several slots with different metrics", () => {
  const slots = resolveWidgetSlots(["claude:5h", "claude:week", "claude:5h"], DEFAULT_AGENT_ORDER, () => true);
  assert.deepEqual(slots, [
    { agentId: "claude", metric: "5h" },
    { agentId: "claude", metric: "week" },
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

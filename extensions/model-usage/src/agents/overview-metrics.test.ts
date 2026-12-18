import assert from "node:assert/strict";
import test from "node:test";

import {
  applyAgentMetricPrefs,
  moveMetric,
  orderLabels,
  parseOverviewMetricPrefs,
  resetAgentMetrics,
  toggleMetric,
} from "./overview-metrics.ts";
import type { UsageCard } from "./usage-card.ts";

const card: UsageCard = {
  title: "Claude",
  account: "me@example.com",
  sections: [
    [{ label: "5h Limit", value: "98%", bar: { fill: 98, remaining: 98 } }],
    [{ label: "Weekly Limit", value: "84%", bar: { fill: 84, remaining: 84 } }],
    [{ label: "Extra Usage", value: "$4" }],
  ],
};

test("cards are unchanged without saved choices", () => {
  assert.equal(applyAgentMetricPrefs(card, { hidden: [], order: [] }), card);
});

test("hidden metrics leave the card and the rest follow the saved order", () => {
  const result = applyAgentMetricPrefs(card, { hidden: ["Extra Usage"], order: ["Weekly Limit"] });
  assert.deepEqual(
    result.sections.map((section) => section.map((row) => row.label)),
    [["Weekly Limit", "5h Limit"]],
  );
  assert.equal(result.account, "me@example.com");
});

test("toggling twice restores a metric", () => {
  const hidden = toggleMetric({}, "claude", "5h Limit");
  assert.deepEqual(hidden.claude.hidden, ["5h Limit"]);
  assert.deepEqual(toggleMetric(hidden, "claude", "5h Limit").claude.hidden, []);
});

test("moving a metric swaps it with its neighbour and stops at the ends", () => {
  const labels = ["5h Limit", "Weekly Limit", "Extra Usage"];
  const moved = moveMetric({}, "claude", labels, "Extra Usage", "up");
  assert.deepEqual(orderLabels(labels, moved.claude.order), ["5h Limit", "Extra Usage", "Weekly Limit"]);
  assert.equal(moveMetric({}, "claude", labels, "5h Limit", "up").claude, undefined);
});

test("unlisted labels keep their original order after listed ones", () => {
  assert.deepEqual(orderLabels(["a", "b", "c", "d"], ["c"]), ["c", "a", "b", "d"]);
});

test("saved choices survive malformed storage", () => {
  assert.deepEqual(parseOverviewMetricPrefs("not json"), {});
  assert.deepEqual(parseOverviewMetricPrefs('{"claude":{"hidden":["x",1],"order":"bad"}}'), {
    claude: { hidden: ["x"], order: [] },
  });
  assert.deepEqual(resetAgentMetrics({ claude: { hidden: ["x"], order: [] } }, "claude"), {});
});

test("analytics stay out of All models until enabled and survive saves and reordering", () => {
  const chart = { label: "30-day activity", group: "Local tokens", series: [1, 2], value: "test" };
  const detail = { ...card, sections: [...card.sections, [chart]] };
  assert.deepEqual(applyAgentMetricPrefs(detail, { hidden: [], order: [] }), card);
  const enabled = toggleMetric({}, "claude", chart.label, true);
  const saved = parseOverviewMetricPrefs(
    JSON.stringify(moveMetric(enabled, "claude", ["5h Limit", chart.label], chart.label, "up")),
  );
  assert.equal(applyAgentMetricPrefs(detail, saved.claude).sections.flat()[0], chart);
  const hidden = toggleMetric(saved, "claude", chart.label, true);
  assert.ok(!applyAgentMetricPrefs(detail, hidden.claude).sections.flat().includes(chart));
});

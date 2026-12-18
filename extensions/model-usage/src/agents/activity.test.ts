import assert from "node:assert/strict";
import test from "node:test";
import { activityRows, dayKey, DAY, tokenRows } from "./activity.ts";
import { parseCloudActivity } from "./cloud-activity.ts";
import { renderUsageCardSvg } from "./usage-card.ts";

const now = Date.parse("2026-12-15T09:00:00Z");
const date = dayKey(now);
test("30 UTC bars include today while comparisons use only complete days", () => {
  const daily: Record<string, number> = { [date]: 9999 };
  for (let i = 1; i <= 14; i++) daily[dayKey(now - i * DAY)] = i <= 7 ? 2 : 1;
  const rows = tokenRows(daily, now);
  assert.equal(rows[0].series?.length, 30);
  assert.deepEqual(rows[0].series?.slice(-3), [2, 2, 9999]);
  assert.equal(rows.at(-1)?.value, "+100%");
  assert.equal(rows.at(-2)?.value, "0%");
  assert.equal(rows.find((r) => r.label.startsWith("Daily average"))?.value, "2 tokens");
  assert.equal(tokenRows({}, now).at(-1)?.value, "No activity");
});

test("model shares, partial prices, and cache reuse are weighted by token counts", () => {
  const rows = activityRows(
    [
      { date, model: "test&1", input: 60, output: 10, cached: 50, cost: 0.3 },
      { date, model: "b", input: 20, output: 10, cached: 10 },
    ],
    now,
    { local: true },
  );
  assert.deepEqual(
    rows.filter((r) => r.share).map((r) => r.share),
    [0.7, 0.3],
  );
  assert.equal(rows.find((r) => r.label === "Cached input")?.value, "60 tokens · 75%");
  assert.match(rows.at(-1)!.label, /partial/);
  for (const appearance of ["light", "dark"] as const) {
    const { svg } = renderUsageCardSvg({ sections: [rows] }, { appearance });
    assert.match(svg, /test&amp;1/);
    assert.doesNotMatch(svg, /NaN|Infinity/);
    assert.match(svg, />Local model mix<\/text>/);
    assert.match(svg, />30 days<\/text>/);
  }
});

test("OpenRouter reports 30 completed days with no synthetic zero for today", () => {
  const events = parseCloudActivity("openrouter", {
    data: [{ date: dayKey(now - DAY), model: "a", requests: 4, prompt_tokens: 80, completion_tokens: 20, usage: 1.2 }],
  });
  const rows = activityRows(events!, now, { completed: true });
  assert.equal(rows[0].series?.at(-1), 100);
  assert.ok(!rows.some((r) => r.label === "Today" || r.label === "Cached input"));
  assert.equal(rows.at(-1)?.value, "$1.20");
});

test("Ollama takes model counts from dated buckets exactly once", () => {
  const group = {
    model: "gemma",
    request_count: 1,
    input_tokens: 4,
    cached_input_tokens: 1,
    output_tokens: 2,
    usage_usd: 0.002,
  };
  const events = parseCloudActivity("ollama", {
    totals: { groups: [group] },
    buckets: [{ from: date + "T00:00:00Z", groups: [group] }],
  });
  assert.equal(events?.length, 1);
  const rows = activityRows(events!, now);
  assert.equal(rows[0].series?.at(-1), 6);
  assert.equal(rows.at(-1)?.value, "< $0.01");
  assert.equal(parseCloudActivity("ollama", { error: "bad" }), undefined);
});

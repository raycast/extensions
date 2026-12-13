import assert from "node:assert/strict";
import test from "node:test";
import {
  parseHistory,
  parseReport,
  percent,
  ratio,
  selectPeriod,
} from "../src/stats.ts";

const summary = {
  total_commands: 4,
  total_input: 1030,
  total_output: 210,
  total_saved: 820,
};
function row(date: string, input: number, saved: number) {
  return {
    date,
    commands: 1,
    input_tokens: input,
    output_tokens: input - saved,
    saved_tokens: saved,
  };
}

const now = new Date("2026-01-02T00:01:00Z");
const report = parseReport({
  summary,
  daily: [
    row("2025-12-26", 10, 8),
    row("2025-12-27", 1000, 800),
    row("2026-01-02", 10, 2),
    row("2025-12-03", 10, 10),
  ],
});

test("period boundaries include the current UTC day across a new year", () => {
  assert.deepEqual(
    selectPeriod(report, "7", now).days.map((r) => r.date),
    ["2026-01-02", "2025-12-27"],
  );
  assert.equal(selectPeriod(report, "30", now).total.commands, 3);
  assert.equal(selectPeriod(report, "1", now).total.saved, 2);
  assert.equal(selectPeriod(report, "all", now).total.saved, 820);
});

test("percentages are weighted by tokens, never averaged across days", () => {
  const { total } = selectPeriod(report, "7", now);
  assert.deepEqual(total, {
    commands: 2,
    input: 1010,
    output: 208,
    saved: 802,
  });
  assert.equal(percent(total), "79.4%");
  assert.equal(percent({ input: 0, saved: 0 }), "—");
  assert.equal(ratio({ input: 0, saved: 0 }), undefined);
});

test("empty reports and invalid reports are different", () => {
  const empty = {
    total_commands: 0,
    total_input: 0,
    total_output: 0,
    total_saved: 0,
  };
  assert.deepEqual(parseReport({ summary: empty, daily: [] }).days, []);
  assert.throws(() => parseReport({ summary, daily: [] }));
  assert.throws(() =>
    parseReport({ summary, daily: [row("yesterday", 10, 0)] }),
  );
  assert.throws(() =>
    parseReport({ summary: { ...summary, total_input: null }, daily: [] }),
  );
});

test("invalid calendar days and impossible savings never reach the widget ring", () => {
  const valid = row("2024-02-29", 100, 75);
  assert.equal(
    parseReport({ summary, daily: [valid] }).days[0].date,
    valid.date,
  );
  for (const entry of [
    { ...valid, date: "2025-02-29" },
    { ...valid, saved_tokens: 101 },
    { ...valid, saved_tokens: -1 },
  ]) {
    assert.throws(
      () => parseReport({ summary, daily: [entry] }),
      /Unexpected RTK report/,
    );
  }
  assert.throws(() =>
    parseReport({ summary: { ...summary, total_saved: 1031 }, daily: [valid] }),
  );
});

test("history drops private arguments and preserves negative savings", () => {
  const entry = {
    id: 7,
    timestamp: now.toISOString(),
    rtk_cmd: "rtk git diff private.txt",
    ...row("2026-01-02", 5, -3),
  };
  const [parsed] = parseHistory({ commands: [entry] });
  assert.equal(parsed.command, "rtk git diff");
  assert.equal(parsed.saved, -3);
  assert.ok(!JSON.stringify(parsed).includes("private"));
  assert.equal(
    parseHistory({
      commands: [{ ...entry, rtk_cmd: "rtk grep secret-string foo" }],
    })[0].command,
    "rtk grep",
  );
  assert.throws(() => parseHistory({ summary }));
});

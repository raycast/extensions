import assert from "node:assert/strict";
import { test } from "node:test";
import { metrics, reportWindow } from "../src/insight-metrics.ts";

test("the last complete hour fits in a single reporting bucket", () => {
  const window = reportWindow("1");
  const end = Date.parse(window.to);
  assert.equal(window.resolution, "HOUR");
  assert.equal(end % 3600000, 0);
  assert.equal(end - Date.parse(window.from), 3600000);
  assert.ok(end <= Date.now() && Date.now() - end < 3600000);
});

test("longer reports end at least a day ago and client reports keep the same window", () => {
  for (const hours of ["24", "168"]) {
    const window = reportWindow(hours);
    assert.equal(window.resolution, "ENTIRE_RANGE");
    assert.ok(Date.now() - Date.parse(window.to) >= 86400000);
    assert.equal(Date.parse(window.to) - Date.parse(window.from), Number(hours) * 3600000);
    assert.deepEqual(reportWindow(hours, window.to), window);
  }
});

test("distinguish missing measurements, idle traffic, and zero errors", () => {
  const row = (count) => ({
    metrics: [
      { type: "FETCH_COUNT", value: count },
      { type: "FETCH_WITH_ERRORS_COUNT", value: 0 },
      { type: "FETCH_LATENCY_P90_MS", value: 12 },
    ],
  });
  assert.equal(metrics({ metrics: [] }).count, "—");
  assert.equal(metrics(row(0)).count, (0).toLocaleString());
  assert.equal(metrics(row(0)).latency, "—");
  assert.equal(metrics(row(0)).errorRate, "—");
  assert.equal(metrics(row(10)).errorRate, (0).toLocaleString(undefined, { style: "percent" }));
});

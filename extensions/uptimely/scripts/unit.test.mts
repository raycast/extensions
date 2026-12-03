import assert from "node:assert/strict";
import { test } from "node:test";

import {
  buildTargetIndex,
  classifyStatus,
  computeUptimePercent,
  formatUptime,
  isHistoryTruncated,
  matchMonitors,
  targetKey,
} from "../src/lib/uptime.ts";

const now = Date.parse("2026-10-12T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
const op = { name: "Operational", color: "#2ab57d" };
const off = { name: "Offline", color: "#fd625e" };

test("classifies Uptimely's default statuses", () => {
  assert.equal(classifyStatus(op), "up");
  assert.equal(classifyStatus(off), "down");
  assert.equal(classifyStatus({ name: "Degraded", color: null }), "degraded");
  assert.equal(classifyStatus(undefined), "unknown");
});

test("uptime is time-weighted and an open segment runs to now", () => {
  const segments = [
    { status: op, starts_at: hoursAgo(9), ends_at: null, root_cause: null },
    { status: off, starts_at: hoursAgo(10), ends_at: hoursAgo(9), root_cause: null },
    { status: op, starts_at: hoursAgo(20), ends_at: hoursAgo(10), root_cause: null },
  ];
  // 19 h up out of 20 h observed.
  assert.equal(computeUptimePercent(segments, 30, now), 95);
});

test("segments are clipped to the window and an empty window has no data", () => {
  const segments = [{ status: off, starts_at: hoursAgo(24 * 60), ends_at: hoursAgo(24 * 40), root_cause: null }];
  assert.equal(computeUptimePercent(segments, 30, now), null);
  assert.equal(formatUptime(null), "No data");
  assert.equal(formatUptime(99.999), "99.99%");
  assert.equal(formatUptime(100), "100%");
  assert.equal(formatUptime(99.5), "99.50%");
});

test("targets join the export to the list by name + type", () => {
  const index = buildTargetIndex([
    { name: "Docs", monitor_type: "Website", url: "https://docs.example.com" },
    { name: "DB", monitor_type: "Port", host: "db.example.com", port: 5432 },
    { name: "Manual", monitor_type: "Manual" },
  ]);
  assert.equal(index.get(targetKey("docs", "website")), "https://docs.example.com");
  assert.equal(index.get(targetKey("DB", "Port")), "db.example.com:5432");
  assert.equal(index.size, 2);
});

test("monitor matching prefers an exact name, then name or target substring", () => {
  const base = {
    description: null,
    active_monitoring_disabled: false,
    failure_threshold: 2,
    created_at: "",
    updated_at: "",
  };
  const monitors = [
    { ...base, id: "1", name: "Docs", monitor_type: "Website", status: op },
    { ...base, id: "2", name: "Docs staging", monitor_type: "Website", status: op },
    { ...base, id: "3", name: "API", monitor_type: "API", status: off },
  ];
  const targets = buildTargetIndex([{ name: "API", monitor_type: "API", url: "https://api.example.com/health" }]);
  assert.deepEqual(
    matchMonitors(monitors, "docs", targets).map((m) => m.id),
    ["1"],
  );
  assert.deepEqual(
    matchMonitors(monitors, "stag", targets).map((m) => m.id),
    ["2"],
  );
  assert.deepEqual(
    matchMonitors(monitors, "api.example", targets).map((m) => m.id),
    ["3"],
  );
  assert.equal(matchMonitors(monitors, "", targets).length, 3);
});

const monitorNamed = (name: string, monitorType = "Website") => ({
  id: name,
  name,
  description: null,
  monitor_type: monitorType,
  status: op,
  active_monitoring_disabled: false,
  failure_threshold: 2,
  created_at: "",
  updated_at: "",
});

test("custom healthy statuses count as up, and words that only contain 'down' are not down", () => {
  assert.equal(classifyStatus({ name: "Healthy", color: null }), "up");
  assert.equal(classifyStatus({ name: "OK", color: null }), "up");
  assert.equal(classifyStatus({ name: "Down", color: null }), "down");
  assert.equal(classifyStatus({ name: "Slowdown", color: null }), "degraded");
  assert.equal(classifyStatus({ name: "Failover active", color: null }), "degraded");
  assert.equal(classifyStatus({ name: "Maintenance", color: null }), "unknown");
});

test("a full page of history that starts inside the window is reported as truncated", () => {
  const page = (count: number, hourStep: number) =>
    Array.from({ length: count }, (_, i) => ({
      status: op,
      starts_at: hoursAgo((i + 1) * hourStep),
      ends_at: hoursAgo(i * hourStep),
      root_cause: null,
    }));
  assert.equal(isHistoryTruncated(page(200, 1), 200, 30, now), true); // 200 h < 30 days
  assert.equal(isHistoryTruncated(page(199, 1), 200, 30, now), false); // not a full page
  assert.equal(isHistoryTruncated(page(200, 4), 200, 30, now), false); // 800 h reaches past the window
});

test("natural AI queries find the monitor by name words or a messy URL", () => {
  const monitors = [monitorNamed("Docs"), monitorNamed("Billing API", "API")];
  const targets = buildTargetIndex([{ name: "Docs", monitor_type: "Website", url: "https://docs.example.com/" }]);
  assert.deepEqual(
    matchMonitors(monitors, "the docs site", targets).map((m) => m.name),
    ["Docs"],
  );
  assert.deepEqual(
    matchMonitors(monitors, "www.docs.example.com/", targets).map((m) => m.name),
    ["Docs"],
  );
  assert.deepEqual(
    matchMonitors(monitors, "the billing api", targets).map((m) => m.name),
    ["Billing API"],
  );
  assert.deepEqual(matchMonitors(monitors, "the status page", targets), []);
});

test("two monitors with the same name and type get no target rather than a wrong one", () => {
  const index = buildTargetIndex([
    { name: "Web", monitor_type: "Website", url: "https://a.example.com" },
    { name: "Web", monitor_type: "Website", url: "https://b.example.com" },
    { name: "Web", monitor_type: "Website", url: "https://c.example.com" },
  ]);
  assert.equal(index.get(targetKey("Web", "Website")), undefined);
});

// Widget scope rules use only aggregate app data. No Apple store is accessed.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  InvalidWidgetSettings,
  changeWidgetSettings,
  defaultWidgetSettings,
  parseWidgetSettings,
  visibleSources,
  widgetTotals,
} from "../src/lib/widget-settings.ts";

const source = (identifier, notifications, latest) => ({
  identifier,
  notifications,
  latest,
  hasDeliveredArchive: !notifications,
});
const sources = [
  source("a", 1, 300),
  source("b", 8, 100),
  source("c", 2, 200),
  source("d", 0),
];
const rules = [{ identifier: "B" }];
const groups = [{ id: "work", name: "Work", apps: ["c", "B"] }];
const installed = new Map([
  ["a", { name: "Zulu", path: "/A" }],
  ["b", { name: "Bravo" }],
  ["c", { name: "Alpha" }],
]);
const base = defaultWidgetSettings();
const view = (config) =>
  visibleSources(sources, rules, groups, installed, config);
const ids = (cfg) => view(cfg).map((x) => x.identifier);
const edits = (...actions) =>
  actions.reduce(changeWidgetSettings, defaultWidgetSettings());
const pin = (id) => ({ kind: "pin", id });
const filter = (value) => ({ kind: "scope", value });

test("private defaults, saved pin order and hidden senders survive a cold start", () => {
  assert.deepEqual(parseWidgetSettings(undefined), base);
  assert.equal(base.totalsOnly, true);
  const picked = edits(
    pin("a"),
    pin("C"),
    pin("c"),
    pin("Idle"),
    filter("pinned"),
  );
  assert.deepEqual(picked.pins, ["a", "C", "Idle"]);
  assert.deepEqual(ids(parseWidgetSettings(JSON.stringify(picked))), [
    "a",
    "c",
    "Idle",
  ]);
  assert.deepEqual(ids({ ...picked, showQuiet: false }), ["a", "c"]);
  assert.deepEqual(ids({ ...picked, scope: "first" }), [
    "a",
    "c",
    "Idle",
    "b",
    "d",
  ]);
  assert.deepEqual(ids({ ...picked, sort: "name" }), ["c", "Idle", "a"]);
  assert.deepEqual(ids({ ...picked, scope: "first", sort: "count" }), [
    "c",
    "a",
    "Idle",
    "b",
    "d",
  ]);
  assert.deepEqual(ids({ ...picked, scope: "ready" }), ["c", "a", "d"]);
  assert.deepEqual(ids({ ...picked, scope: "kept" }), ["b"]);
  assert.deepEqual(ids({ ...picked, scope: "all", sort: "recent" }), [
    "a",
    "c",
    "b",
    "d",
  ]);
  assert.deepEqual(ids({ ...picked, scope: "group", groupId: "work" }), [
    "b",
    "c",
  ]);
  assert.deepEqual(ids({ ...picked, scope: "group", groupId: "removed" }), []);
  assert.deepEqual(ids({ ...picked, scope: "pinned", pins: [] }), []);
  assert.deepEqual(widgetTotals(view(picked)), {
    waiting: "3",
    ready: "3",
    kept: "0",
    apps: 2,
    protectedShare: 0,
  });
});

test("hiding removes a pin, restoring does not re-pin, and moving a stale item cannot create a pin", () => {
  const hidden = edits(
    pin("a"),
    { kind: "hide", id: "A" },
    { kind: "hide", id: "a" },
    { kind: "moveFirst", id: "a" },
  );
  assert.deepEqual(hidden.pins, []);
  assert.deepEqual(hidden.hidden, ["A"]);
  assert.ok(!ids(hidden).includes("a"));
  assert.deepEqual(
    changeWidgetSettings(hidden, { kind: "restore", id: "a" }),
    base,
  );
  const restored = changeWidgetSettings(hidden, pin("a"));
  assert.deepEqual(restored.hidden, []);
  assert.deepEqual(restored.pins, ["a"]);
  assert.deepEqual(
    edits(pin("b"), pin("c"), { kind: "moveFirst", id: "c" }).pins,
    ["c", "b"],
  );
  assert.deepEqual(edits(pin("a"), { kind: "unpin", id: "A" }).pins, []);
});

test("invalid storage is never treated as permission to show all apps", () => {
  for (const bad of [
    "{",
    "null",
    "[]",
    ...[
      { version: 2 },
      { pins: null },
      { hidden: [7] },
      { pins: ["a", "A"] },
      { pins: ["A"], hidden: ["a"] },
      { scope: "bogus" },
      { groupId: "work" },
      { scope: "group" },
      { layout: "unknown" },
      { showQuiet: 0 },
      { showAge: null },
      { sort: "invalid" },
      { totalsOnly: 1 },
      { hidden: [" a"] },
      { scope: "__proto__" },
    ].map((v) => JSON.stringify({ ...base, ...v })),
  ]) {
    assert.throws(() => parseWidgetSettings(bad), InvalidWidgetSettings);
  }
  assert.throws(() => edits(pin("")), InvalidWidgetSettings);
  assert.throws(() => edits(filter("invalid")), InvalidWidgetSettings);
});

test("unknown deliveries are lower bounds and never appear as zero or a fabricated ratio", () => {
  assert.deepEqual(widgetTotals(view(base)), {
    waiting: "11+",
    ready: "3+",
    kept: "8",
    apps: 4,
    protectedShare: undefined,
  });
  const onlyUnknown = edits(pin("d"), filter("pinned"));
  assert.equal(widgetTotals(view(onlyUnknown)).waiting, "—");
  assert.equal(
    widgetTotals(view(onlyUnknown).map((r) => ({ ...r, protected: true })))
      .kept,
    "—",
  );
  assert.equal(widgetTotals([]).waiting, "0");
  assert.equal(widgetTotals([]).protectedShare, undefined);
});

test("every subset of pins and hidden apps is isolated across view changes", () => {
  for (let mask = 0; mask < 256; mask++) {
    const actions = sources.flatMap((s, i) =>
      mask & (1 << i) ? [pin(s.identifier)] : [],
    );
    for (const [i, s] of sources.entries())
      if (mask & (1 << (i + 4)))
        actions.push({ kind: "hide", id: s.identifier });
    const cfg = edits(...actions);
    for (const scope of ["pinned", "first", "all", "kept", "ready"]) {
      const visible = ids({ ...cfg, scope });
      assert.equal(new Set(visible).size, visible.length);
      assert.ok(!visible.some((id) => cfg.hidden.includes(id)));
      if (scope === "pinned") assert.deepEqual(visible, cfg.pins);
    }
  }
});

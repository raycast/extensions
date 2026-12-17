import assert from "node:assert/strict";
import { test } from "node:test";
import { Machine, period, providerRows, Quota, remainingPercent } from "../src/model";
import { defaults, preferenceSettings, RingWindow, ringRows } from "../src/provider-rings";
import { meterColor, quotaMeters } from "../src/quota-meter";

function session(left: number, minutes = 300): Quota {
  return { kind: "session", label: "Session", windowDurationMins: minutes, usedPercent: 100 - left };
}
const week = { kind: "weekly", label: "Weekly", usedPercent: 10, resetsAt: "2026-12-19T12:00:00Z" };
function machine(id: string, windows: Quota[], label?: string, driver = "codex"): Machine {
  return {
    id,
    name: id,
    online: true,
    providers: [
      {
        driver,
        instanceId: driver,
        displayName: driver,
        enabled: true,
        auth: { email: id + "@example.org", label },
        usageLimits: { windows },
      },
    ],
  };
}

const small = machine("A", [session(80), week]);
const large = machine("B", [session(60)], "Max (5x)");
const other = machine("C", [session(30)], undefined, "claudeAgent");
const rows = providerRows([small, large, other]);
const grouped = { ...defaults, grouping: "provider" as const };
const sum = { ...grouped, calculation: "sum" as const };

test("filtering and grouping retain separate accounts by default and keep numbering stable", () => {
  const onlyCodex = { ...defaults, providers: ["codex"] };
  const separate = ringRows(rows, onlyCodex);
  assert.equal(separate.length, 2);
  assert.notEqual(separate[0].name, separate[1].name);
  assert.deepEqual(ringRows([...rows].reverse(), onlyCodex).reverse(), separate);
  assert.equal(ringRows(rows, defaults).length, 3);
  assert.deepEqual(ringRows(rows, { ...defaults, providers: ["gemini"] }), []);
  assert.equal(ringRows(rows, grouped).length, 2);
  assert.equal(ringRows(rows, { ...grouped, grouping: "all" }).length, 1);
});

test("weights use explicit plan multipliers, allow per-account overrides and ignore missing periods", () => {
  const codex = ringRows(rows, grouped).find((r) => r.driver === "codex")!;
  assert.deepEqual(codex.windows.map(period), ["5h", "7d"]);
  assert.equal(remainingPercent(codex.windows[0]), (80 + 60 * 5) / 6);
  assert.equal(remainingPercent(codex.windows[1]), 90);
  const id = rows.find((r) => r.machine === "B")!.id;
  const custom = ringRows(rows, { ...grouped, weights: { [id]: 3 } }).find((r) => r.driver === "codex")!;
  assert.equal(remainingPercent(custom.windows[0]), 65);
  assert.ok(!JSON.stringify(custom).includes("@example.org"));
});

test("sums preserve percentages over 100 but normalize ring fills and keep resets in the breakdown", () => {
  const windows: RingWindow[] = ringRows(rows, { ...sum, providers: ["codex"] })[0].windows;
  assert.deepEqual(
    windows.map((w) => w.totalLeft),
    [140, 90],
  );
  assert.deepEqual(windows.map(remainingPercent), [70, 90]);
  assert.match(windows[0].breakdown!, /out of 200%/);
  assert.match(windows[1].breakdown!, /1\/2 accounts reporting/);
  assert.match(windows[1].breakdown!, /Resets/);
  assert.equal(windows[1].resetsAt, undefined);
});

test("combine all matching accounts before the row limit and count shared machines and model limits only once", () => {
  const machines = Array.from({ length: 8 }, (_, i) => machine(String(i), [session(80), session(25)]));
  const shared = { ...machines[0], id: "second-host" };
  const combined = ringRows(providerRows([...machines, shared, machine("empty", [])]), sum);
  assert.equal(combined.length, 1);
  const w: RingWindow = combined[0].windows[0];
  assert.equal(w.totalLeft, 200);
  assert.equal(remainingPercent(w), 25);
  assert.match(w.breakdown!, /8\/9 accounts reporting/);
});

test("different durations stay distinct and zero is a valid reading", () => {
  const pair = providerRows([machine("one", [session(0)]), machine("two", [session(100, 60)])]);
  const windows: RingWindow[] = ringRows(pair, sum)[0].windows;
  assert.deepEqual(windows.map(period), ["1h", "5h"]);
  assert.deepEqual(
    windows.map((w) => w.totalLeft),
    [100, 0],
  );
});

test("source plan multipliers work without exposing plan labels", () => {
  const hub: Machine = {
    id: "hub",
    name: "Hub",
    online: true,
    sources: [
      {
        id: "source",
        label: "Hub",
        accounts: [
          { id: "a", driver: "codex", plan: "Max 20×", usageLimits: { windows: [session(100)] } },
          { id: "b", driver: "codex", plan: "Plus", usageLimits: { windows: [session(0)] } },
        ],
      },
    ],
  };
  const readings = providerRows([hub]);
  assert.deepEqual(
    readings.map((r) => r.multiplier),
    [20, 1],
  );
  assert.equal(remainingPercent(ringRows(readings, grouped)[0].windows[0]), 2000 / 21);
});

test("both ring layouts support custom colors and preserve low quota warnings", () => {
  const colors = ["#abcdef", "#987654"];
  for (const style of ["rings", "nested"] as const) {
    const render = (left: number) =>
      quotaMeters(style, [left, 75], "dark", colors)
        .map((icon) => Buffer.from(icon.split(",")[1], "base64").toString())
        .join("");
    assert.ok(colors.every((color) => render(50).includes(color)));
    assert.ok(render(10).includes(meterColor(10, 0, "dark")));
    assert.ok(!render(10).includes(colors[0]));
  }
  assert.equal(meterColor(90, 0, "dark", ['" onload="bad']), meterColor(90, 0, "dark"));
});

test("custom pools add two Claude subscriptions and keep a named third account independent", () => {
  const hosts = [
    machine("one", [session(80), week], undefined, "claudeAgent"),
    machine("two", [session(60), week], undefined, "claudeAgent"),
    machine("three", [session(45), week], undefined, "claudeAgent"),
  ];
  const identities = new Map<string, string>();
  const accounts = providerRows(hosts, identities);
  const [a, b, c] = accounts.map((row) => row.id);
  assert.equal(identities.get(a), "one@example.org");
  const settings = {
    ...sum,
    grouping: "pools" as const,
    pools: [
      { name: "Claude $500", accounts: [a, b] },
      { name: "Claude $20", accounts: [c] },
    ],
  };
  const pools = ringRows([...accounts].reverse(), settings);
  assert.deepEqual(
    pools.map((r) => r.name),
    ["Claude $500", "Claude $20"],
  );
  assert.ok(pools.every((r) => r.driver === "claudeAgent"));
  assert.deepEqual(
    pools[0].windows.map((w: RingWindow) => w.totalLeft),
    [140, 180],
  );
  assert.deepEqual(pools[0].windows.map(remainingPercent), [70, 90]);
  assert.deepEqual(pools[1].windows.map(remainingPercent), [45, 90]);
  assert.ok(!JSON.stringify(pools).includes("@example.org"));
  const weighted = ringRows(accounts, { ...settings, calculation: "weighted", weights: { [a]: 3, [b]: 1, [c]: 20 } });
  assert.equal(remainingPercent(weighted[0].windows[0]), 75);
  assert.equal(remainingPercent(weighted[1].windows[0]), 45);
  const partial = ringRows(accounts.slice(1), settings);
  assert.equal(partial[0].id, pools[0].id);
  assert.equal(partial[0].name, "Claude $500");
  const reading: RingWindow = partial[0].windows[0];
  assert.match(reading.breakdown!, /1\/2 accounts reporting/);
  assert.equal(remainingPercent(partial[0].windows[0]), 60);
  assert.equal(ringRows(accounts.slice(2), settings)[0].name, "Claude $20");
});

test("pools respect provider filters, leave unassigned rows separate and never double count", () => {
  const [a, b, c] = rows;
  const settings = {
    ...sum,
    grouping: "pools" as const,
    pools: [
      { name: "Mixed", accounts: [a.id, a.id, b.id] },
      { name: "Duplicate", accounts: [a.id] },
    ],
  };
  const result = ringRows(rows, settings);
  assert.equal(result.length, 2);
  assert.equal(result[0].driver, "");
  assert.equal(result[1].id, c.id);
  const combined: RingWindow = result[0].windows[0];
  assert.equal(combined.totalLeft, 110);
  const filtered = ringRows(rows, { ...settings, providers: ["claudeAgent"] });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].driver, "claudeAgent");
  assert.equal(remainingPercent(filtered[0].windows[0]), 30);
});

test("widget settings choose the display and keep saved providers, pools and weights", () => {
  const saved = {
    ...defaults,
    style: "nested" as const,
    providers: ["claudeAgent"],
    pools: [{ name: "Max", accounts: ["a"] }],
    weights: { a: 5 },
  };
  // Raycast's defaults: twin rings and one row per account.
  const plain = preferenceSettings({ display: "rings", grouping: "separate", calculation: "weighted" }, saved);
  assert.deepEqual(plain, { ...saved, style: "rings", colors: ["", ""], textColors: ["", ""] });
  const custom = preferenceSettings(
    {
      display: "none",
      grouping: "pools",
      calculation: "sum",
      firstRing: "#7dcafb",
      secondRing: "default",
      firstPercent: "red",
      secondPercent: "#ACB4C5",
    },
    saved,
  );
  assert.equal(custom.style, "none");
  assert.equal(custom.grouping, "pools");
  assert.equal(custom.calculation, "sum");
  assert.deepEqual(custom.providers, ["claudeAgent"]);
  assert.deepEqual(
    [custom.colors, custom.textColors],
    [
      ["#7dcafb", ""],
      ["", "#ACB4C5"],
    ],
  );
  assert.deepEqual([custom.pools, custom.weights], [saved.pools, saved.weights]);
  assert.equal(preferenceSettings({ display: "bogus", grouping: "?" }, defaults).style, "rings");
});

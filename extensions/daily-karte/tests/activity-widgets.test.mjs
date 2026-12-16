import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
// The checked-in Raycast API CLI already depends on the same esbuild.
const { buildSync } = createRequire(require.resolve("@raycast/api/package.json"))("esbuild");
process.env.TZ = "Europe/Berlin";
const compiled = buildSync({
  stdin: {
    contents:
      'export * from "./src/lib/activity-views"; export * from "./tests/fixtures/activity-fixture"; export * from "./src/lib/activity-query"; export * from "./src/lib/activity-svg";',
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: "cjs",
  platform: "node",
  write: false,
});
const model = { exports: {} };
Function("module", "exports", "require", compiled.outputFiles[0].text)(model, model.exports, require);
const {
  buildViews,
  fixtureActivity,
  readWidgetRecords,
  periodBounds,
  topBuckets,
  overviewRanks,
  dayBuckets,
  activitySVG,
  overviewBarArtwork,
  miniDuration,
  MAX_DURATION,
  MINUTE,
  localMidnight,
  prioritizedBands,
} = model.exports;
const at = (s) => new Date(s).getTime();
const rec = (id, start, end, props = {}) => ({
  id,
  cardId: id,
  name: id,
  icon: "book",
  color: "blue",
  start: start === null ? null : at(start),
  end: at(end),
  ...props,
});

test("activity model distinguishes zero, untimed and future", () => {
  const v = fixtureActivity;
  assert.equal(v.today.logged, 570 * MINUTE);
  assert.equal(v.today.coverage, v.today.logged);
  assert.equal(v.today.bands.length, 6);
  assert.equal(v.today.hours.length, 24);
  assert.deepEqual(
    v.week.map((d) => (d.state === "future" ? null : d.value.logged / MINUTE)),
    [300, 0, 530, 425, 570, null, null],
  );
  assert.equal(v.weekUntimed, 1);
  assert.equal(v.weekLogged, 1825 * MINUTE);
  assert.equal(v.weekCeiling, 600 * MINUTE);
});
test("local Monday is the week boundary and record clips at midnight", () => {
  const before = rec("before", "2026-02-08T23:10:00", "2026-02-09T00:10:00");
  const shared = rec("midnight", "2026-02-09T23:30:00", "2026-02-10T00:20:00");
  const leaves = rec("at-boundary", "2026-02-08T23:30:00", "2026-02-09T00:00:00");
  const dot = rec("point", null, "2026-02-10T00:00:00");
  const future = rec("planned", "2026-02-10T13:00:00", "2026-02-10T13:45:00");
  const now = at("2026-02-10T13:05:00");
  const v = buildViews([before, shared, leaves, dot, future], now);
  assert.equal(v.firstDay, "2026-02-09");
  assert.deepEqual(periodBounds(now, "week"), { from: localMidnight("2026-02-09"), through: now });
  assert.deepEqual(periodBounds(now, "day"), { from: localMidnight("2026-02-10"), through: now });
  assert.deepEqual(
    v.week.map((d) => (d.state === "future" ? null : d.value.logged / MINUTE)),
    [40, 20, null, null, null, null, null],
  );
  assert.equal(v.today.points.length, 1);
  assert.equal(v.week[0].value.points.length, 0);
  assert.deepEqual(
    v.today.hours.slice(13, 15).map((h) => h.state),
    ["current", "future"],
  );
  assert.deepEqual(
    v.today.hours[13].layers.map((layer) => layer.state),
    ["gap", "future"],
  );
});
test("23/25-hour local days keep real elapsed durations and repeated times distinct", () => {
  const spring = buildViews(
    [rec("jump", "2026-03-29T01:30:00", "2026-03-29T03:30:00")],
    at("2026-03-29T23:59:00"),
  ).today;
  assert.equal(spring.to - spring.from, 23 * 60 * MINUTE);
  assert.equal(spring.hours.length, 23);
  assert.ok(!spring.hours.some((h) => h.clock.startsWith("02:")));
  assert.equal(spring.logged, 60 * MINUTE);
  assert.equal(spring.bands[0].hours.length, 3);
  const fall = buildViews(
    [rec("repeat", "2026-10-25T02:15:00+02:00", "2026-10-25T02:45:00+01:00")],
    at("2026-10-25T23:59:00"),
  ).today;
  assert.equal(fall.to - fall.from, 25 * 60 * MINUTE);
  assert.equal(fall.hours.length, 25);
  const two = fall.hours.filter((h) => h.clock.startsWith("02:00"));
  assert.equal(two.length, 2);
  assert.notEqual(two[0].clock, two[1].clock);
  assert.ok(two[1].start > two[0].start);
  assert.equal(fall.logged, 90 * MINUTE);
  assert.equal(fall.bands[0].hours.length, 5);
});
test("overlap counts once for coverage yet belongs to both categories", () => {
  const v = buildViews(
    [
      rec("Alpha", "2026-02-10T11:00:00", "2026-02-10T12:15:00"),
      rec("Beta", "2026-02-10T11:35:00", "2026-02-10T12:35:00"),
    ],
    at("2026-02-10T13:00:00"),
  );
  assert.equal(v.today.logged, 135 * MINUTE);
  assert.equal(v.today.coverage, 95 * MINUTE);
  assert.deepEqual(
    v.today.hours[11].layers.map((s) => s.state),
    ["recorded", "overlap"],
  );
  assert.deepEqual(
    v.today.hours[12].layers.map((s) => s.state),
    ["overlap", "recorded", "gap"],
  );
});
test("Other and shared category order conserve absolute time", () => {
  const amounts = Array.from({ length: 13 }, (_, i) => ({
    key: String(i),
    name: String(i),
    icon: "leaf",
    color: "sage",
    ms: (13 - i) * MINUTE,
  }));
  const bars = topBuckets(amounts);
  assert.equal(bars.length, 8);
  assert.equal(bars.at(-1).name, "Other");
  assert.equal(
    bars.reduce((sum, k) => sum + k.ms, 0),
    amounts.reduce((sum, k) => sum + k.ms, 0),
  );
  const day = dayBuckets([amounts[2], amounts.at(-1)], bars);
  assert.deepEqual(
    day.map((a) => [a.name, a.ms]),
    [
      ["2", 11 * MINUTE],
      ["Other", MINUTE],
    ],
  );
});
test("first quarter page keeps current/latest useful rows without dropping bands", () => {
  const v = buildViews([rec("early", "2026-02-10T08:00:00", "2026-02-10T10:00:00")], at("2026-02-10T19:23:00"));
  const bands = prioritizedBands(v.today);
  assert.deepEqual(
    bands.slice(0, 2).map((b) => b.label),
    ["16–20", "08–12"],
  );
  assert.equal(new Set(bands.map((b) => b.start)).size, 6);
  assert.equal(v.week.length, 7);
  for (const rows of [3, 6, 9]) assert.ok(Math.ceil((1 + bands.length) / rows) <= 4);
});
test("compact comparison is three consecutive days, including across Mondays", () => {
  assert.deepEqual(
    fixtureActivity.recent.map((d) => d.date),
    ["2026-02-11", "2026-02-12", "2026-02-13"],
  );
  assert.deepEqual(
    fixtureActivity.recent.map((d) => d.value.logged / MINUTE),
    [530, 425, 570],
  );
  assert.equal(fixtureActivity.recentCeiling, 600 * MINUTE);
  const monday = at("2026-02-09T15:00:00");
  const mondayView = buildViews([rec("Sat", "2026-02-07T10:00:00", "2026-02-07T11:00:00")], monday);
  assert.deepEqual(
    mondayView.recent.map((d) => d.date),
    ["2026-02-07", "2026-02-08", "2026-02-09"],
  );
  assert.equal(mondayView.recent[0].value.logged, 60 * MINUTE);
  assert.equal(mondayView.weekLogged, 0);
  assert.deepEqual(periodBounds(monday, "recent"), { from: localMidnight("2026-02-07"), through: monday });
});
test("compact horizontal stacks compare day totals on a common scale", () => {
  const v = fixtureActivity;
  for (const dark of [false, true])
    for (const day of v.recent) {
      const source = overviewBarArtwork(day, topBuckets(v.recentAmounts), v.recentCeiling, dark);
      assert.equal(source.length, 5);
      const artwork = source.map((s, slot) => {
        assert.ok(s.startsWith("data:image/svg+xml,"));
        const svg = decodeURIComponent(s.slice("data:image/svg+xml,".length));
        assert.match(svg, /viewBox="0 0 16 16"/);
        assert.ok(svg.includes('data-slot="' + slot + '"'));
        assert.doesNotMatch(svg, /<foreignObject|<script|href=|NaN|undefined/);
        return svg;
      });
      const coloredWidths = artwork.flatMap((svg, i) => {
        const rectangles = Array.from(
          svg.matchAll(/<rect x="([^"]+)" y="4" width="([^"]+)" height="8" rx="0" fill="([^"]+)"\/>/g),
        ).slice(1); // The first rectangle is a full-width neutral track.
        let end = 0;
        return rectangles.map((m) => {
          assert.ok(Math.abs(+m[1] - end) < 1e-10, "continuous painted interval in slot " + i);
          end = +m[1] + +m[2];
          assert.ok(end <= 16 + 1e-10);
          return +m[2];
        });
      });
      assert.ok(Math.abs(coloredWidths.reduce((n, w) => n + w, 0) - (80 * day.value.logged) / v.recentCeiling) < 1e-10);
    }

  const w = buildViews([rec("point", null, "2026-02-10T09:00:00")], at("2026-02-10T10:00:00"));
  const withUntimed = w.recent.at(-1);
  assert.equal(withUntimed.value.logged, 0);
  assert.equal(withUntimed.value.points.length, 1);
  const noTimed = decodeURIComponent(overviewBarArtwork(withUntimed, [], v.recentCeiling, false)[0]);
  assert.match(noTimed, /<path /);
  assert.equal((noTimed.match(/<rect /g) ?? []).length, 1);
});
test("Overview ranks the top three using the entire timed total", () => {
  const ranked = overviewRanks(fixtureActivity.today);
  assert.deepEqual(
    ranked.map((a) => [a.name, a.percent]),
    [
      ["Focus", "56%"],
      ["Move", "16%"],
      ["Meet", "15%"],
    ],
  );
  assert.equal(overviewRanks({ amounts: [], logged: 0 }).length, 0);
  const equal = { ...ranked[0], name: "Tie", key: "000" };
  const sortedKeys = (amounts) => overviewRanks({ amounts, logged: 815 * MINUTE }).map((a) => a.key);
  assert.deepEqual(
    sortedKeys([ranked[2], ranked[1], ranked[0], equal]),
    sortedKeys([equal, ranked[0], ranked[1], ranked[2]]),
  );
});
test("SVG renders shared week scale, proportional shares and safely escaped category names", () => {
  const v = buildViews(
    [rec("html", "2026-02-10T10:00:00", "2026-02-10T11:00:00", { name: "<script> & label", icon: "leaf" })],
    at("2026-02-10T20:00:00"),
  );
  for (const dark of [true, false]) {
    for (const name of ["mosaic", "mix", "week"]) {
      const svg = activitySVG(v, name, dark);
      assert.doesNotMatch(svg, /<script|NaN|undefined|<foreignObject|href=|SAMPLE/);
      assert.match(svg, /&lt;script&gt;/);
    }
    const b = activitySVG(fixtureActivity, "mix", dark);
    const widths = Array.from(
      b.matchAll(/data-share-ms="(\d+)"[^>]+><title>[^<]+<\/title><rect x="[^"]+" y="[^"]+" width="([^"]+)"/g),
      (m) => [+m[1], +m[2]],
    );
    assert.equal(widths.length, 4);
    for (const [ms, width] of widths) assert.ok(Math.abs(width / 676 - ms / fixtureActivity.today.logged) < 1e-10);
    const c = activitySVG(fixtureActivity, "week", dark);
    assert.match(c, /data-status="future">/);
    assert.match(c, /data-status="elapsed" data-total="0"/);
    const heights = Array.from(
      c.matchAll(/data-ms="(\d+)"><title>[^<]+<\/title><rect x="[^"]+" y="[^"]+" width="[^"]+" height="([^"]+)"/g),
      (m) => [+m[1], +m[2]],
    );
    assert.ok(heights.length >= 11);
    for (const [ms, h] of heights) assert.ok(Math.abs(h / 174 - ms / fixtureActivity.weekCeiling) < 1e-10);
  }
  assert.equal(miniDuration(100), "<1m");
});
test("only permitted fields in a user-scoped Firestore read, and invalid paths fail", async () => {
  const session = { config: { projectId: "example-activity" }, uid: "fixture-only", idToken: "synthetic" };
  const from = localMidnight("2026-02-09"),
    through = from + 6 * MAX_DURATION;
  const item = {
    document: {
      name: "projects/example-activity/databases/(default)/documents/users/fixture-only/entries/test",
      fields: {
        id: { stringValue: "test" },
        cardId: { stringValue: "read" },
        name: { stringValue: "Read" },
        icon: { stringValue: "book" },
        color: { stringValue: "lavender" },
        start: { nullValue: null },
        end: { integerValue: String(from) },
      },
    },
  };
  let hit = 0;
  const data = await readWidgetRecords(session, from, through, async (url, request) => {
    hit++;
    assert.match(url, /users\/fixture-only:runQuery$/);
    assert.equal(request.method, "POST");
    const q = JSON.parse(request.body).structuredQuery;
    assert.deepEqual(q.from, [{ collectionId: "entries" }]);
    assert.deepEqual(
      q.select.fields.map((f) => f.fieldPath),
      ["id", "cardId", "name", "icon", "color", "start", "end"],
    );
    assert.deepEqual(
      q.where.compositeFilter.filters.map((f) => [
        f.fieldFilter.field.fieldPath,
        f.fieldFilter.op,
        Number(f.fieldFilter.value.integerValue),
      ]),
      [
        ["end", "GREATER_THAN_OR_EQUAL", from],
        ["end", "LESS_THAN_OR_EQUAL", through],
      ],
    );
    return [item];
  });
  assert.equal(hit, 1);
  assert.equal(data[0].start, null);
  await assert.rejects(
    readWidgetRecords(session, from, through, async () => [item, item]),
    /inconsistent/,
  );
  const other = structuredClone(item);
  other.document.name = other.document.name.replace("fixture-only", "someone-else");
  await assert.rejects(
    readWidgetRecords(session, from, through, async () => [other]),
    /invalid format/,
  );
  await assert.rejects(
    readWidgetRecords(session, from, from + 9 * MAX_DURATION, async () => {
      throw Error("should not call service");
    }),
    /window is invalid/,
  );
});
test("release manifest preserves Today and includes exactly the approved live widgets", () => {
  const m = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.deepEqual(
    m.widgets.map((w) => w.name),
    ["daily-summary", "day-mosaic", "week-stack"],
  );
  assert.equal(m.preferences, undefined);
});
test("live loaders query only the requested account period and skip the service when signed out", async () => {
  const bundle = buildSync({
    entryPoints: ["src/lib/activity-runtime.ts"],
    bundle: true,
    external: ["../auth", "./activity-query"],
    format: "cjs",
    platform: "node",
    write: false,
  }).outputFiles[0].text;
  const live = { exports: {} };
  const now = at("2026-02-13T15:00:00");
  class FixedDate extends Date {
    static now() {
      return now;
    }
  }
  const session = { uid: "synthetic-only" };
  let signedIn = false;
  const called = [];
  Function(
    "module",
    "exports",
    "require",
    "Date",
    bundle,
  )(
    live,
    live.exports,
    (id) => {
      if (id === "../auth") return { getWidgetSession: async () => (signedIn ? session : null) };
      if (id === "./activity-query")
        return {
          readWidgetRecords: async (s, from, through) => {
            assert.equal(s, session);
            called.push({ from, through });
            return [];
          },
        };
      throw Error("Unexpected dependency while testing live loaders");
    },
    FixedDate,
  );
  const loaders = ["loadDayWidget", "loadWeekWidget", "loadLiveWeek"];
  for (const loader of loaders) assert.equal(await live.exports[loader](), null);
  assert.deepEqual(called, []);
  signedIn = true;
  for (const loader of loaders) {
    const empty = await live.exports[loader]();
    assert.equal(empty.today.logged, 0);
    assert.ok(empty.recent.every((d) => d.value.logged === 0));
  }
  assert.deepEqual(
    called,
    ["day", "recent", "week"].map((period) => periodBounds(now, period)),
  );
});

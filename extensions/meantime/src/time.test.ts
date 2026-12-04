import assert from "node:assert/strict";
import { test } from "node:test";

import { DateTime, Settings } from "luxon";

import { dayDiff, findZone, formats, isDaytime, offsetLabel, sunHours, westToEast, zonesText } from "./time.ts";

// Pin "here" so the tests don't depend on the Mac they run on.
Settings.defaultZone = "America/Los_Angeles";
process.env.TZ = "America/Los_Angeles";
// Tuesday, November 24, 2026, 14:00 in Los Angeles.
const NOW = DateTime.fromISO("2026-11-24T22:00:00Z", { zone: "utc" });

test("findZone: abbreviations, cities, spoken names, offsets, IANA names", () => {
  assert.equal(findZone("Pacific Time")?.iana, "America/Los_Angeles");
  assert.equal(findZone("eastern standard time")?.iana, "America/New_York");
  assert.equal(findZone("GMT+5:30")?.iana, "UTC+5:30");
  assert.equal(findZone("-08:00")?.label, "UTC−8");
  assert.equal(findZone("+0530")?.iana, "UTC+5:30");
  assert.equal(findZone("ist")?.iana, "Asia/Kolkata");
  assert.equal(findZone("New York")?.iana, "America/New_York");
  assert.equal(findZone("sao paulo")?.iana, "America/Sao_Paulo");
  assert.equal(findZone("Europe/Berlin")?.label, "Berlin");
  assert.equal(findZone("utc")?.label, "UTC");
  assert.equal(findZone("local")?.label, "Local");
  assert.equal(findZone("narnia"), undefined);
});

test("offsets, order and day differences", () => {
  assert.equal(offsetLabel(NOW.setZone("Asia/Kolkata")), "UTC+5:30");
  assert.equal(offsetLabel(NOW.setZone("America/Los_Angeles")), "UTC−8");
  assert.equal(offsetLabel(NOW.setZone("UTC")), "UTC");
  const zones = ["Asia/Tokyo", "UTC", "America/Los_Angeles", "Asia/Kolkata"].map((iana) => ({ iana, label: iana }));
  assert.deepEqual(
    westToEast(zones, NOW).map((z) => z.iana),
    ["America/Los_Angeles", "UTC", "Asia/Kolkata", "Asia/Tokyo"],
  );
  assert.equal(dayDiff(NOW, "Asia/Tokyo", "America/Los_Angeles"), 1);
  assert.equal(dayDiff(NOW, "America/Los_Angeles", "America/Los_Angeles"), 0);
});

test("the sun: real hours for Los Angeles in November, polar night, none for UTC", () => {
  const sun = sunHours("America/Los_Angeles", NOW);
  assert.ok(sun && typeof sun === "object");
  assert.ok(sun.rise > 6 * 60 + 30 && sun.rise < 7 * 60, `sunrise ${sun.rise}`); // about 6:40am
  assert.ok(sun.set > 16 * 60 + 30 && sun.set < 17 * 60, `sunset ${sun.set}`); // about 4:45pm
  assert.equal(sunHours("Arctic/Longyearbyen", NOW), "night");
  assert.equal(sunHours("UTC", NOW), undefined);
  assert.equal(isDaytime("America/Los_Angeles", NOW), true); // 2pm
  assert.equal(isDaytime("Asia/Tokyo", NOW), true); // 7am Wednesday, after sunrise
  assert.equal(isDaytime("America/Los_Angeles", NOW.plus({ hours: 8 })), false); // 10pm
});

test("formats for copying", () => {
  const f = formats(NOW, "Asia/Kolkata", NOW);
  assert.equal(f.iso, "2026-11-25T03:30:00+05:30");
  assert.equal(f.isoUtc, "2026-11-24T22:00:00Z");
  assert.equal(f.epoch, String(Date.parse("2026-11-24T22:00:00Z") / 1000));
  assert.equal(f.relative, "Now");
  assert.match(f.day, /^Wednesday, November 25, 2026 · Week 48 · Day 329$/);
});

test("zones use the tz database's modern names, each with coordinates", async () => {
  const { allZones } = await import("./time.ts");
  const names = allZones().map((z) => z.iana);
  assert.ok(names.includes("Asia/Kolkata") && !names.includes("Asia/Calcutta"));
  assert.ok(names.includes("Europe/Kyiv") || names.includes("Europe/Kiev"));
  assert.equal(findZone("kolkata")?.iana, "Asia/Kolkata");
  assert.ok(
    allZones()
      .find((z) => z.iana === "Asia/Kolkata")
      ?.keywords.includes("ist"),
  );
});

test("zonesText: one line per zone, ready to paste", () => {
  const zones = [
    { iana: "America/Los_Angeles", name: "Los Angeles" },
    { iana: "UTC", name: "UTC" },
    { iana: "Asia/Kolkata", name: "Kolkata" },
  ];
  assert.equal(
    zonesText(zones, NOW, false),
    [
      "2:00 PM Tue, Nov 24 · Los Angeles (UTC−8)",
      "10:00 PM Tue, Nov 24 · UTC (UTC)",
      "3:30 AM Wed, Nov 25 · Kolkata (UTC+5:30)",
    ].join("\n"),
  );
  assert.equal(zonesText(zones.slice(0, 1), NOW, true), "14:00 Tue, Nov 24 · Los Angeles (UTC−8)");
});

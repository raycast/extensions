import assert from "node:assert/strict";
import { test } from "node:test";
import { batteryOverview, compactDeviceName } from "../src/devices/battery-overview.ts";

test("orders reported online batteries, preserves zero and counts missing quota responses", () => {
  const get = (serialNumber, batteryLevel, extra = {}) => ({
    serialNumber,
    name: serialNumber,
    batteryLevel,
    online: true,
    ...extra,
  });
  const result = batteryOverview(
    [
      get("High", 90),
      get("Offline", 1, { online: false }),
      get("Empty", 0),
      get("Unknown", undefined, { quotaError: "timeout" }),
      get("Invalid", 120),
    ],
    123,
  );
  assert.deepEqual(
    result.gauges.map((g) => [g.name, g.level]),
    [
      ["Empty", 0],
      ["High", 90],
    ],
  );
  assert.equal(result.failed, 1);
  assert.equal(result.online, 4);
  assert.equal(result.checkedAt, 123);
});
test("distinguishes all offline from an online device without a battery", () => {
  assert.equal(batteryOverview([{ online: false }]).online, 0);
  assert.equal(batteryOverview([{ online: true }]).online, 1);
  assert.equal(batteryOverview([]).total, 0);
});

test("puts the identifying suffix first only for supported factory names", () => {
  assert.equal(compactDeviceName("STREAM Ultra X-0076"), "0076 · Ultra X");
  assert.equal(compactDeviceName("Garage Ultra X-0076"), "Garage Ultra X-0076");
});

test("keeps later devices available to widget filters", () => {
  const devices = Array.from({ length: 14 }, (_, i) => ({
    name: "Unit " + i,
    serialNumber: String(i),
    online: true,
    batteryLevel: i,
  }));
  assert.equal(batteryOverview(devices).gauges.at(-1).name, "Unit 13");
});

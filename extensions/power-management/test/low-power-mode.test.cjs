const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, resolve } = require("node:path");
const { after, test } = require("node:test");

const output = mkdtempSync(join(tmpdir(), "raycast-power-test-"));
after(() => rmSync(output, { recursive: true, force: true }));

execFileSync(process.execPath, [
  require.resolve("typescript/bin/tsc"),
  "--module",
  "commonjs",
  "--target",
  "es2022",
  "--skipLibCheck",
  "--outDir",
  output,
  resolve(__dirname, "../src/power/lowPowerMode.ts"),
]);

const { disableLowPowerMode } = require(join(output, "lowPowerMode.js"));
const { PowerMode, PowerSource } = require(join(output, "types.js"));

const cases = [
  ["keep High Power on battery", PowerMode.Low, PowerMode.High, [[PowerMode.Automatic, PowerSource.AC]]],
  ["keep High Power on AC", PowerMode.High, PowerMode.Low, [[PowerMode.Automatic, PowerSource.Battery]]],
  ["change both Low Power profiles together", PowerMode.Low, PowerMode.Low, [[PowerMode.Automatic, "all"]]],
  ["change only the available profile", PowerMode.Low, undefined, [[PowerMode.Automatic, PowerSource.AC]]],
  ["skip authorization when Low Power is already off", PowerMode.High, PowerMode.Automatic, []],
];

for (const [name, acMode, batteryMode, expectedWrites] of cases) {
  test(name, async () => {
    const writes = [];
    await disableLowPowerMode({
      getProfiles: async () => ({ [PowerSource.AC]: acMode, [PowerSource.Battery]: batteryMode }),
      setMode: async (...args) => {
        writes.push(args);
      },
    });
    assert.deepEqual(writes, expectedWrites);
  });
}

test("skip authorization when profiles cannot be read", async () => {
  await assert.rejects(
    disableLowPowerMode({
      getProfiles: async () => ({}),
      setMode: async () => assert.fail("An unavailable profile must stay unchanged"),
    }),
    /Could not read the power profiles/,
  );
});

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/supply-gauges.ts"), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const gaugesModule = { exports: {} };
new Function("exports", "require", "module", outputText)(gaugesModule.exports, require, gaugesModule);
const { getSupplyGauges, getGaugesImage } = gaugesModule.exports;

const stats = {
  blackInkLevel: "85",
  cyanInkLevel: "10",
  magentaInkLevel: "9",
  yellowInkLevel: "0",
  wasteTonerBottle: "16% used",
};
const summarize = (gauges) => gauges.map(({ id, percent, needsAttention }) => [id, percent, needsAttention]);

test("toner below 10% needs attention", () => {
  assert.deepEqual(summarize(getSupplyGauges(stats)), [
    ["black", 85, false],
    ["cyan", 10, false],
    ["magenta", 9, true],
    ["yellow", 0, true],
    ["waste", 16, false],
  ]);
});

test("waste bottle needs attention from 90% used", () => {
  const getWaste = (wasteTonerBottle) => getSupplyGauges({ ...stats, wasteTonerBottle }).at(-1);
  assert.equal(getWaste("89% used").needsAttention, false);
  assert.equal(getWaste("90% used").needsAttention, true);
});

test("a missing color level is unknown, not empty", () => {
  const cyan = getSupplyGauges({ ...stats, cyanInkLevel: null })[1];
  assert.equal(cyan.percent, null);
  assert.equal(cyan.needsAttention, false);
  assert.equal(cyan.status, "Level unknown");
});

test("monochrome printer without waste bottle only shows black", () => {
  const gauges = getSupplyGauges({
    blackInkLevel: "50",
    cyanInkLevel: null,
    magentaInkLevel: null,
    yellowInkLevel: null,
    wasteTonerBottle: null,
  });
  assert.deepEqual(summarize(gauges), [["black", 50, false]]);
});

test("the image shows every gauge in both themes", () => {
  for (const theme of ["light", "dark"]) {
    const image = getGaugesImage(getSupplyGauges(stats), theme);
    const svg = Buffer.from(image.replace("data:image/svg+xml;base64,", ""), "base64").toString();
    for (const text of ["85%", "10%", "9%", "0%", "16%", "Waste Bottle"]) assert.ok(svg.includes(`>${text}</text>`));
    // Five tracks, and no level arc for the empty yellow toner.
    assert.equal(svg.match(/<path /g).length, 9);
  }
});

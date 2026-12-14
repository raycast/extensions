import { test } from "node:test";
import assert from "node:assert/strict";
import { deltaE2000, parseColor, rankByColor, rgbToLab, toHex } from "../src/color.ts";
import { PENS } from "../src/pens.ts";

test("CIEDE2000 matches Sharma et al. reference pairs", () => {
  const pairs: [number[], number[], number][] = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 3.1571, -77.2803], [50, 0, -82.7485], 2.8615],
    [[50, -1.3802, -84.2814], [50, 0, -82.7485], 1.0],
    [[50, 2.5, 0], [56, -27, -3], 31.903],
    [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373],
    [[90.9257, -0.5406, -0.9208], [88.6381, -0.8985, -0.7239], 1.5381],
  ];
  for (const [a, b, expected] of pairs) {
    assert.ok(Math.abs(deltaE2000(a as never, b as never) - expected) < 1e-3, `${a} vs ${b}`);
  }
});

test("parses hex and rgb inputs", () => {
  assert.deepEqual(parseColor("#fff"), [255, 255, 255]);
  assert.deepEqual(parseColor("C2413B"), [194, 65, 59]);
  assert.deepEqual(parseColor("rgb(10, 20, 30)"), [10, 20, 30]);
  assert.deepEqual(parseColor("10 20 30"), [10, 20, 30]);
  assert.equal(parseColor("rgb(300,0,0)"), undefined);
  assert.equal(toHex([194, 65, 59]), "#C2413B");
});

test("white is L=100", () => {
  assert.ok(Math.abs(rgbToLab([255, 255, 255])[0] - 100) < 1e-3);
});

test("a pen's own color ranks itself first", () => {
  for (const pen of PENS) {
    const [best] = rankByColor(parseColor(pen.hex)!, PENS);
    assert.equal(best.deltaE, 0);
  }
});

test("pen data is sane", () => {
  assert.equal(PENS.length, 488);
  assert.equal(new Set(PENS.map((p) => p.num)).size, PENS.length);
  assert.ok(rankByColor([0, 0, 0], PENS)[0].deltaE < 1);
  assert.equal(rankByColor([255, 255, 255], PENS)[0].item.num, "600");
  assert.equal(rankByColor([194, 65, 59], PENS)[0].item.num, "605");
});

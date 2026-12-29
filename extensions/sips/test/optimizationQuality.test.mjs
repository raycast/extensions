// Run with node --test test/optimizationQuality.test.mjs on Node 24.
import assert from "node:assert/strict";
import test from "node:test";
import { batchQualities, parseQuality, validateQuality } from "../src/utilities/optimizationQuality.ts";

test("command and AI accept the full quality range", () => {
  for (let value = 0; value <= 100; value++) {
    assert.equal(parseQuality(String(value)), value);
    assert.equal(validateQuality(value), value);
  }
  assert.deepEqual(batchQualities(["image.jpg"], parseQuality(" "), false), [50]);
  for (const value of [-1, 101, Infinity, NaN, "20px", "0xff"]) {
    assert.throws(() => parseQuality(String(value)));
    assert.throws(() => validateQuality(value));
  }
});

test("mixed batches apply quality only to lossy outputs", () => {
  const files = ["a.JPG", "b.webp", "c.avif", "d.heic", "e.tiff", "f.png", "g.svg"];
  assert.deepEqual(batchQualities(files, 0, false), [0, 0, 0, 0, undefined, undefined, undefined]);
  assert.deepEqual(batchQualities(files, 100, true), [100, undefined, undefined, 100, undefined, undefined, undefined]);
  assert.throws(() => batchQualities([...files, "h.PDF"], 50, false), /PDF/);
  assert.throws(() => batchQualities(["g.svg"], 0, false), /blank/);
  assert.deepEqual(batchQualities(["g.svg"], undefined, false), [undefined]);
});

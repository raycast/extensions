import assert from "node:assert/strict";
import test from "node:test";

import { progressRingSvg } from "./progress-ring.ts";

test("progressRingSvg draws a round-ended arc over a faint track", () => {
  const svg = progressRingSvg(0.62, "#8B8BF5", "white");
  assert.match(svg, /stroke-linecap="round"/);
  assert.match(svg, /opacity="0.1"/);
  // More than half the ring takes the large-arc flag.
  assert.match(svg, / A 40 40 0 1 1 /);
});

test("progressRingSvg shows a full ring in colour and an empty one as track only", () => {
  const full = progressRingSvg(1, "#8B8BF5", "white");
  assert.doesNotMatch(full, /<path/);
  assert.match(full, /stroke="#8B8BF5" opacity="1"/);
  assert.doesNotMatch(progressRingSvg(0, "#8B8BF5", "white"), /<path/);
});

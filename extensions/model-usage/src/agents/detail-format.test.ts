import assert from "node:assert/strict";
import test from "node:test";

import { generateAsciiBar } from "./detail-format.ts";

test("generateAsciiBar reserves room for the percentage label at narrow detail widths", () => {
  assert.equal(generateAsciiBar(50), "▰▰▰▰▰▰▱▱▱▱▱▱");
});

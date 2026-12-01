import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { createRequire } from "node:module";
const source = readFileSync(
  new URL("../src/display-number.ts", import.meta.url),
  "utf8",
);
const code = ts.transpile(source, { module: ts.ModuleKind.CommonJS });
const module = { exports: {} };
new Function("exports", "require", "module", code)(
  module.exports,
  createRequire(import.meta.url),
  module,
);
const { displayNumber } = module.exports;
test("accepts positive display numbers and surrounding whitespace", () => {
  assert.equal(displayNumber(" 12 "), 12);
  assert.equal(displayNumber("1"), 1);
});
test("rejects ambiguous input and numbers outside the bridge Int32 range", () => {
  for (const value of [
    "",
    " ",
    "0",
    "-1",
    "+1",
    "1.5",
    "01",
    "1e2",
    "0x10",
    "2x",
    "2147483648",
    "9007199254740993",
  ]) {
    assert.throws(() => displayNumber(value));
  }
});

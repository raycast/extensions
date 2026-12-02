import { test } from "node:test";
import assert from "node:assert/strict";
import { compareVersions, installCommand, parsePbVersion } from "./pb";

test("compareVersions orders dotted versions numerically", () => {
  assert.ok(compareVersions("0.7.0", "0.8.0") < 0);
  assert.ok(compareVersions("0.10.0", "0.8.0") > 0);
  assert.equal(compareVersions("0.8.0", "0.8"), 0);
});

test("parsePbVersion reads pb --version output", () => {
  assert.equal(parsePbVersion("pb 0.8.0\n"), "0.8.0");
  assert.equal(parsePbVersion("nonsense"), null);
});

test("installCommand picks the right architecture", () => {
  assert.match(installCommand("arm64"), /aarch64-apple-darwin/);
  assert.match(installCommand("x64"), /x86_64-apple-darwin/);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { formatFileSize } from "../src/lib/utils.ts";

test("sizes shrink in 1024 steps and B shows as an integer", () => {
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(1536), "1.5 KB");
  assert.equal(formatFileSize(5 * 1024 * 1024), "5.0 MB");
});

test("missing or zero sizes are not shown", () => {
  assert.equal(formatFileSize(undefined), undefined);
  assert.equal(formatFileSize(0), undefined);
});

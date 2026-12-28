import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import * as care from "../src/mint-care.ts";

// DZG-912 review 12-03 C-F3: a cached autocare.list answer ("on") must never be the base of a Memory Auto Care write.
const kept = { memory: { available: true, enabled: true, threshold: 92 } } as never;
const src = (file: string) => readFileSync(join(import.meta.dirname, "..", "src", file), "utf8");

test("F3: a kept answer that is still being read again, or failed, offers no Memory Auto Care write", () => {
  const freshCare = (care as Record<string, unknown>).freshCare as (
    d: unknown,
    loading: boolean,
    error: Error | undefined,
  ) => unknown;
  assert.equal(typeof freshCare, "function", "freshCare is missing");
  assert.equal(freshCare(kept, true, undefined), undefined, "loading");
  assert.equal(freshCare(kept, false, new Error("timeout")), undefined, "error");
  assert.equal(freshCare(kept, false, undefined), kept, "answered");
  assert.equal(freshCare(undefined, false, undefined), undefined);
});

test("F3: Mac Status draws Memory's Auto Care actions only from the fresh answer", () => {
  assert.match(src("mint-status.tsx"), /<MemoryCareActions care=\{freshCare\(/);
});

test("F3: a threshold change on an answer that says off stays off", () => {
  const off = { memory: { available: true, enabled: false, threshold: 92 } } as never;
  assert.equal(care.memoryRequest(off, { threshold: 85 }).enabled, false);
});

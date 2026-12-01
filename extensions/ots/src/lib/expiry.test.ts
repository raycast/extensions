import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPIRY_OPTIONS, findExpiry } from "./expiry";

test("has 7 options in order with matching seconds", () => {
  assert.deepEqual(
    EXPIRY_OPTIONS.map((option) => option.value),
    ["300", "1800", "3600", "21600", "86400", "259200", "604800"],
  );
  for (const option of EXPIRY_OPTIONS) assert.equal(option.seconds, Number(option.value));
});

test("findExpiry finds 24h", () => {
  assert.equal(findExpiry("86400").shortLabel, "24h");
});

test("findExpiry falls back to 24h", () => {
  assert.equal(findExpiry("bogus").value, "86400");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { validateSecret } from "./secret";

const emptyResult = { ok: false, reason: "empty", message: "Clipboard is empty, so copy a secret first" };

test("undefined is empty", () => assert.deepEqual(validateSecret(undefined), emptyResult));
test('"" is empty', () => assert.deepEqual(validateSecret(""), emptyResult));
test("whitespace only is empty", () => assert.deepEqual(validateSecret("   \n"), emptyResult));

test("2048 chars ok", () => {
  const text = "a".repeat(2048);
  assert.deepEqual(validateSecret(text), { ok: true, secret: text });
});

test("2049 chars too long", () => {
  assert.deepEqual(validateSecret("a".repeat(2049)), {
    ok: false,
    reason: "too-long",
    message: "Secret too long · 2,049 / 2,048 characters",
  });
});

test("keeps text untouched", () => {
  assert.deepEqual(validateSecret("  pass \n"), { ok: true, secret: "  pass \n" });
});

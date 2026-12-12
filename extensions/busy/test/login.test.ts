import assert from "node:assert/strict";
import { test } from "node:test";
import { LoginError, parseLogin } from "../src/lib/login.ts";

test("parses JSON copied from console", () => {
  assert.deepEqual(parseLogin('{"refreshToken":"r","apiKey":"k"}'), { refreshToken: "r", apiKey: "k" });
});

test("trims whitespace and surrounding quotes", () => {
  assert.deepEqual(parseLogin('  "{\\"refreshToken\\":\\"r\\",\\"apiKey\\":\\"k\\"}"  '), {
    refreshToken: "r",
    apiKey: "k",
  });
});

test("rejects invalid JSON", () => {
  assert.throws(
    () => parseLogin("not json"),
    (error) => error instanceof LoginError && error.message.includes("Paste the text copied from app.busy.no"),
  );
});

test("rejects missing fields", () => {
  assert.throws(
    () => parseLogin('{"refreshToken":"r"}'),
    (error) => error instanceof LoginError && error.message.includes("apiKey"),
  );
  assert.throws(
    () => parseLogin('{"refreshToken":null,"apiKey":"k"}'),
    (error) => error instanceof LoginError && error.message.includes("refreshToken"),
  );
});

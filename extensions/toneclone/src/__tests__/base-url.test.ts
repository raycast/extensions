import test from "node:test";
import assert from "node:assert/strict";
import { normalizeBaseUrl } from "../base-url.ts";

test("defaults to the production API when unset or blank", () => {
  assert.equal(normalizeBaseUrl(undefined), "https://api.toneclone.ai");
  assert.equal(normalizeBaseUrl("   "), "https://api.toneclone.ai");
});

test("strips trailing slashes so `${baseUrl}/personas` is not `//personas`", () => {
  // The backend router does not collapse duplicate slashes: GET //personas is a 404.
  assert.equal(normalizeBaseUrl("https://api.toneclone.ai/"), "https://api.toneclone.ai");
  assert.equal(normalizeBaseUrl("  http://localhost:8080//  "), "http://localhost:8080");
});

test("keeps a path prefix intact", () => {
  assert.equal(normalizeBaseUrl("https://example.com/api/"), "https://example.com/api");
});

test("rejects non-http(s) and malformed URLs", () => {
  assert.throws(() => normalizeBaseUrl("ftp://example.com"), /Invalid API URL format/);
  assert.throws(() => normalizeBaseUrl("not a url"), /Invalid API URL format/);
});

test("a credential pasted into API URL is never echoed in errors", () => {
  assert.throws(
    () => normalizeBaseUrl("tc_private_test_credential"),
    (error: Error) => {
      assert.match(error.message, /Invalid API URL format/);
      assert.ok(!error.message.includes("tc_private_test_credential"));
      return true;
    },
  );
});

test("only explicit loopback hosts may use plaintext and secrets are disallowed in API URLs", () => {
  for (const url of [
    "http://api.example.com",
    "http://localhost.example.org",
    "http://localhost@example.org",
    "https://key@example.org",
    "https://example.org?key=foo",
    "https://example.org/#private",
    "http://[::2]",
  ])
    assert.throws(() => normalizeBaseUrl(url), /Invalid API URL/);
  for (const url of ["http://127.0.0.1:3000", "http://[::1]:8000"]) assert.equal(normalizeBaseUrl(url), url);
});

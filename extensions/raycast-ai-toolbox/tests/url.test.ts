import { test } from "node:test";
import assert from "node:assert/strict";
import { completionUrl, modelsUrl, normalizeBaseUrl } from "../src/lib/url";

test("normalizeBaseUrl: DeepSeek default when empty", () => {
  assert.equal(normalizeBaseUrl(""), "https://api.deepseek.com/v1");
  assert.equal(normalizeBaseUrl(undefined), "https://api.deepseek.com/v1");
});

test("normalizeBaseUrl: strips trailing slash", () => {
  assert.equal(
    normalizeBaseUrl("https://api.deepseek.com/v1/"),
    "https://api.deepseek.com/v1",
  );
});

test("normalizeBaseUrl: strips accidental /chat/completions suffix", () => {
  assert.equal(
    normalizeBaseUrl("https://api.deepseek.com/v1/chat/completions"),
    "https://api.deepseek.com/v1",
  );
});

test("normalizeBaseUrl: keeps bare origin without forcing /v1", () => {
  assert.equal(normalizeBaseUrl("https://api.deepseek.com"), "https://api.deepseek.com");
});

test("normalizeBaseUrl: rejects credentials, query, fragment", () => {
  assert.throws(() => normalizeBaseUrl("https://u:p@api.deepseek.com/v1"));
  assert.throws(() => normalizeBaseUrl("https://api.deepseek.com/v1?x=1"));
  assert.throws(() => normalizeBaseUrl("https://api.deepseek.com/v1#frag"));
});

test("normalizeBaseUrl: rejects non-http protocol", () => {
  assert.throws(() => normalizeBaseUrl("ftp://api.deepseek.com/v1"));
});

test("completionUrl / modelsUrl", () => {
  assert.equal(
    completionUrl("https://api.deepseek.com/v1"),
    "https://api.deepseek.com/v1/chat/completions",
  );
  assert.equal(
    modelsUrl("https://api.deepseek.com/v1"),
    "https://api.deepseek.com/v1/models",
  );
  assert.equal(
    completionUrl("https://api.deepseek.com/v1/"),
    "https://api.deepseek.com/v1/chat/completions",
  );
});

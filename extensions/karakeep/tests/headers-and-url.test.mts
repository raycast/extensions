import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeApiError, redact } from "../src/utils/apiError.ts";
import { hasHeader, mergeHeaders, parseCustomHeaders } from "../src/utils/headers.ts";
import { buildFetchTarget, sanitizeUrlForDisplay, stripUrlCredentials } from "../src/utils/url.ts";

describe("parseCustomHeaders", () => {
  it("returns an empty object for empty or whitespace input", () => {
    assert.deepEqual(parseCustomHeaders(undefined), {});
    assert.deepEqual(parseCustomHeaders(""), {});
    assert.deepEqual(parseCustomHeaders("   \n  "), {});
  });

  it("parses JSON object custom headers and deduplicates case-insensitively", () => {
    const parsed = parseCustomHeaders(
      '{"P-Access-Token-Id": "id-123", "P-Access-Token": "tok-456", "p-access-token": "tok-789"}',
    );
    assert.deepEqual(parsed, {
      "P-Access-Token-Id": "id-123",
      "p-access-token": "tok-789",
    });
  });

  it("parses Name: Value lines including colons and semicolons in values", () => {
    const parsed = parseCustomHeaders(
      "X-Time: 12:34:56\nCookie: session=abc; theme=dark\nP-Access-Token-Id: id-1",
    );
    assert.deepEqual(parsed, {
      "X-Time": "12:34:56",
      Cookie: "session=abc; theme=dark",
      "P-Access-Token-Id": "id-1",
    });
  });

  it("rejects malformed JSON without echoing secret values", () => {
    assert.throws(() => parseCustomHeaders('{"P-Access-Token": "supersecret"'), /Custom headers JSON is invalid/);
    assert.throws(() => parseCustomHeaders('["a"]'), /must be a JSON object/);
    assert.throws(() => parseCustomHeaders('{"X-Test": {"nested": true}}'), /must have a string, number, or boolean value/);
  });

  it("rejects invalid header names and header injection characters", () => {
    assert.throws(() => parseCustomHeaders("Bad Header: value"), /Invalid custom header name/);
    assert.throws(() => parseCustomHeaders("missing-colon"), /"Name: Value" format/);
    assert.throws(() => parseCustomHeaders('{"X-Test": "a\\r\\nInjected: b"}'), /must not contain line breaks/);
  });
});

describe("mergeHeaders", () => {
  it("replaces earlier headers case-insensitively and preserves Bearer auth", () => {
    const merged = mergeHeaders(
      { "Content-Type": "application/json", "User-Agent": "Raycast Extension" },
      { "user-agent": "CustomUA", "P-Access-Token": "secret", authorization: "Basic wrong" },
      { Authorization: "Bearer ak1_real" },
    );

    assert.deepEqual(merged, {
      "Content-Type": "application/json",
      "user-agent": "CustomUA",
      "P-Access-Token": "secret",
      Authorization: "Bearer ak1_real",
    });
    assert.equal(hasHeader(merged, "AUTHORIZATION"), true);
  });
});

describe("URL credential handling", () => {
  it("leaves URLs without credentials untouched", () => {
    assert.deepEqual(stripUrlCredentials("https://karakeep.example.com/api/v1/bookmarks?limit=10"), {
      url: "https://karakeep.example.com/api/v1/bookmarks?limit=10",
    });
  });

  it("strips embedded credentials and computes Basic auth header", () => {
    const result = buildFetchTarget(
      "https://my%40user:pass%3Aword@karakeep.example.com",
      "/api/v1/bookmarks?limit=10",
    );

    assert.equal(result.url, "https://karakeep.example.com/api/v1/bookmarks?limit=10");
    assert.equal(
      result.basicAuthHeader,
      `Basic ${Buffer.from("my@user:pass:word").toString("base64")}`,
    );
  });

  it("sanitizes URLs for display without breaking @ path segments", () => {
    assert.equal(
      sanitizeUrlForDisplay("https://user:secret@karakeep.example.com"),
      "https://karakeep.example.com",
    );
    assert.equal(
      sanitizeUrlForDisplay("https://karakeep.example.com/@alice"),
      "https://karakeep.example.com/@alice",
    );
  });
});

describe("credential redaction", () => {
  it("redacts Bearer, Basic, URL userinfo, and Karakeep keys", () => {
    const input =
      "Failed for https://alice:s3cr3t@karakeep.example.com with Basic dXNlcjpwYXNz and Bearer tok123 and ak1_abc";
    const output = redact(input);
    assert.equal(
      output,
      "Failed for https://[redacted]@karakeep.example.com with Basic [redacted] and Bearer [redacted] and [redacted]",
    );
    assert.equal(
      describeApiError('{"message":"Basic dXNlcjpwYXNz rejected at https://u:p@host"}', 401),
      "Basic [redacted] rejected at https://[redacted]@host",
    );
  });
});

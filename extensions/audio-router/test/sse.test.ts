import assert from "node:assert/strict";
import { test } from "node:test";

import { SSEParser } from "../src/api.ts";

test("parses complete events and skips comments", () => {
  const parser = new SSEParser();
  assert.deepEqual(parser.push('event: state\ndata: {"a":1}\n\n: keep-alive\n\nevent: state\ndata: {"a":2}\n\n'), [
    { event: "state", data: '{"a":1}' },
    { event: "state", data: '{"a":2}' },
  ]);
});

test("an event split across chunks arrives once it's complete", () => {
  const parser = new SSEParser();
  assert.deepEqual(parser.push("event: sta"), []);
  assert.deepEqual(parser.push('te\ndata: {"a"'), []);
  assert.deepEqual(parser.push(":1}\n"), []);
  assert.deepEqual(parser.push("\n"), [{ event: "state", data: '{"a":1}' }]);
});

test("CRLF line ends, multi-line data, and the default event name", () => {
  const parser = new SSEParser();
  assert.deepEqual(parser.push("data: one\r\ndata: two\r\n\r\n"), [{ event: "message", data: "one\ntwo" }]);
});

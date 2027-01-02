import assert from "node:assert/strict";
import { test } from "node:test";
import { FrameReader, encodeFrame } from "../src/protocol/connection.ts";
import { uuidv7 } from "../src/protocol/ids.ts";
import { defaultSocketPath } from "../src/protocol/socket.ts";

test("frames split across chunks and packed together both decode", () => {
  const a = encodeFrame({ type: "heartbeat" });
  const b = encodeFrame({ type: "hello", protocol: 1, client: "test" });
  const bytes = Buffer.concat([a, b]);
  const reader = new FrameReader();
  assert.deepEqual(reader.push(bytes.subarray(0, 3)), []);
  assert.deepEqual(reader.push(bytes.subarray(3, a.length + 2)), [{ type: "heartbeat" }]);
  assert.deepEqual(reader.push(bytes.subarray(a.length + 2)), [{ type: "hello", protocol: 1, client: "test" }]);
});

test("a frame is a 4-byte big-endian length, then the JSON", () => {
  const frame = encodeFrame({ type: "heartbeat" });
  assert.equal(frame.readUInt32BE(0), 20);
  assert.equal(frame.subarray(4).toString(), '{"type":"heartbeat"}');
});

test("a frame over 16 MiB is refused", () => {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(16 * 1024 * 1024 + 1, 0);
  assert.throws(() => new FrameReader().push(head), /frame of/);
});

test("the socket path follows botd's XDG rule", () => {
  assert.equal(defaultSocketPath({ XDG_RUNTIME_DIR: "/run/user/501" }, "/Users/o"), "/run/user/501/botd/server.sock");
  assert.equal(defaultSocketPath({ XDG_STATE_HOME: "/s" }, "/Users/o"), "/s/botd/run/server.sock");
  assert.equal(defaultSocketPath({}, "/Users/o"), "/Users/o/.local/state/botd/run/server.sock");
});

test("ids are version 7 UUIDs that sort by time", () => {
  const a = uuidv7(1_700_000_000_000);
  const b = uuidv7(1_700_000_000_001);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.ok(a < b);
});

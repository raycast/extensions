import test from "node:test";
import assert from "node:assert/strict";
import { matchesSnapshot } from "../src/media-snapshot.mjs";
const bytes = new Uint8Array(300000).fill(27);
const before = { size: bytes.length, mtimeMs: 1, ctimeMs: 1 };
function fixture(data, change = {}, end = {}) {
  let stats = 0;
  return {
    stat: async () => ({
      ...before,
      ctimeMs: 2,
      ...change,
      ...(stats++ ? end : {}),
    }),
    async read(chunk, offset, length, pos) {
      const part = data.subarray(pos, pos + Math.min(length, 40000));
      chunk.set(part, offset);
      return { bytesRead: part.length };
    },
  };
}
test("metadata-only changes preserve matching bytes across short reads", async () => {
  assert.equal(await matchesSnapshot(fixture(bytes), before, bytes), true);
  assert.equal(
    await matchesSnapshot(fixture(bytes, { mtimeMs: 2 }), before, bytes),
    true,
  );
});
test("reject changed last byte, truncation and changes during verification", async () => {
  const changed = bytes.slice();
  changed[changed.length - 1] = 8;
  for (const file of [
    fixture(changed),
    fixture(bytes.subarray(0, 200)),
    fixture(bytes, { size: 1 }),
    fixture(bytes, {}, { mtimeMs: 4 }),
  ])
    assert.equal(await matchesSnapshot(file, before, bytes), false);
});
test("unchanged metadata avoids a second read", async () => {
  assert.equal(
    await matchesSnapshot({ stat: async () => before }, before, bytes),
    true,
  );
});

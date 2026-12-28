import assert from "node:assert/strict";
import test from "node:test";
import { installFromDMG } from "../src/install-mint.ts";
import { appVersion, dmgBytes, dropAfter, fakeMac, serve, sha256, stallAfter, type Seen } from "./install-fixture.mts";

// Review 12-03, C-F16: a download ends only when nothing arrives for a while, never because it is slow, and a
// retry asks for the rest of the same release instead of starting again from byte 0.

const bytes = dmgBytes();
const etag = `"${sha256(bytes)}"`;

test(
  "a download that stops arriving is ended after the stall time, and the retry asks only for the rest",
  {
    timeout: 60_000,
  },
  async () => {
    const seen: Seen[] = [];
    const mac = fakeMac({
      fetch: serve(bytes, { seen, body: (start, attempt) => (attempt === 0 ? stallAfter(bytes, 600_000) : undefined) }),
    });
    const result = await installFromDMG(mac.folder, () => undefined, {
      appPath: mac.appPath,
      trash: mac.trash,
      retryDelays: [0, 0],
      stallMs: 1_500,
      tools: mac.tools,
    });
    assert.equal(result.outcome, "installed");
    assert.equal(appVersion(mac.appPath), "1.2.7");
    assert.deepEqual(seen, [
      { range: undefined, ifRange: undefined },
      { range: "bytes=600000-", ifRange: etag },
    ]);
  },
);

test("a slow download that keeps arriving is never cut off", { timeout: 60_000 }, async () => {
  // 1.2 MB in 40 pieces 150 ms apart: 6 s in all, twice the 3 s stall time, never 3 s without a byte. The gap is a
  // twentieth of the stall time so a loaded Mac (other test files, other runs) cannot stretch one gap past it; at
  // 400 ms against 1.5 s it failed under full-suite load on 2026-12-03.
  const slow = () => {
    let offset = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        await new Promise((resolve) => setTimeout(resolve, 150));
        if (offset >= bytes.length) return controller.close();
        controller.enqueue(new Uint8Array(bytes.subarray(offset, offset + 30_000)));
        offset += 30_000;
      },
    });
  };
  const seen: Seen[] = [];
  const mac = fakeMac({ fetch: serve(bytes, { seen, body: slow }) });
  const result = await installFromDMG(mac.folder, () => undefined, {
    appPath: mac.appPath,
    trash: mac.trash,
    retryDelays: [],
    stallMs: 3_000,
    tools: mac.tools,
  });
  assert.equal(result.outcome, "installed");
  assert.equal(seen.length, 1);
});

test(
  "dropped connections resume where they stopped; a release that changed starts again whole",
  {
    timeout: 60_000,
  },
  async () => {
    const seen: Seen[] = [];
    // Each answer carries 500 KB then closes early; three answers finish the 1.2 MB.
    const mac = fakeMac({ fetch: serve(bytes, { seen, body: (start) => dropAfter(bytes, start, 500_000) }) });
    const result = await installFromDMG(mac.folder, () => undefined, {
      appPath: mac.appPath,
      trash: mac.trash,
      retryDelays: [0, 0],
      stallMs: 1_500,
      tools: mac.tools,
    });
    assert.equal(result.outcome, "installed");
    assert.deepEqual(
      seen.map((request) => request.range),
      [undefined, "bytes=500000-", "bytes=1000000-"],
    );
    // The server no longer has that release: it ignores the If-Range and sends a whole new one (200), which is used
    // only if it matches its own sha256.
    const other = dmgBytes(1_100_000);
    let calls = 0;
    const changed = serve(bytes, { body: (start) => dropAfter(bytes, start, 500_000) });
    const newer = serve(other);
    const switched = fakeMac({
      fetch: (async (url: string, init?: RequestInit) =>
        calls++ === 0 ? changed(url, init) : newer(url, init)) as typeof fetch,
    });
    const again = await installFromDMG(switched.folder, () => undefined, {
      appPath: switched.appPath,
      trash: switched.trash,
      retryDelays: [0],
      stallMs: 1_500,
      tools: switched.tools,
    });
    assert.equal(again.outcome, "installed");
  },
);

test(
  "a connection that never finishes ends as a download failure, after a bounded number of tries",
  {
    timeout: 60_000,
  },
  async () => {
    const seen: Seen[] = [];
    // 50 KB per answer: 24 answers would be needed; the tries are capped well before.
    const mac = fakeMac({ fetch: serve(bytes, { seen, body: (start) => dropAfter(bytes, start, 50_000) }) });
    const result = await installFromDMG(mac.folder, () => undefined, {
      appPath: mac.appPath,
      trash: mac.trash,
      retryDelays: [0, 0],
      stallMs: 1_500,
      tools: mac.tools,
    });
    assert.equal(result.outcome === "failed" && result.why, "download");
    assert.ok(seen.length <= 10, `${seen.length} tries`);
    // And one that stalls every time ends too, in about (tries × stall time).
    const stalled = fakeMac({ fetch: serve(bytes, { body: () => stallAfter(bytes, 10) }) });
    const started = Date.now();
    const stuck = await installFromDMG(stalled.folder, () => undefined, {
      appPath: stalled.appPath,
      trash: stalled.trash,
      retryDelays: [0, 0],
      stallMs: 1_000,
      tools: stalled.tools,
    });
    assert.equal(stuck.outcome === "failed" && stuck.why, "download");
    assert.ok(Date.now() - started < 20_000, `${Date.now() - started} ms`);
  },
);

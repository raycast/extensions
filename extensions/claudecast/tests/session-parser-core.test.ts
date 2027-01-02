import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  METADATA_SOFT_LINE_LIMIT,
  isMissingPathError,
  readCustomTitle,
  latestSessionTitle,
  shouldStopMetadataScan,
} from "../src/lib/session-parser-core.ts";

test("metadata scan continues past the soft limit until it sees a user entry", () => {
  assert.equal(shouldStopMetadataScan(METADATA_SOFT_LINE_LIMIT, false), false);
  assert.equal(shouldStopMetadataScan(METADATA_SOFT_LINE_LIMIT, true), true);
});

test("metadata scan has no arbitrary line cap before a user entry", () => {
  assert.equal(shouldStopMetadataScan(10_000, false), false);
  assert.equal(shouldStopMetadataScan(10_000, true), true);
});

test("only missing-path errors are safe to suppress", () => {
  assert.equal(isMissingPathError({ code: "ENOENT" }), true);
  assert.equal(isMissingPathError({ code: "ENOTDIR" }), true);
  assert.equal(isMissingPathError({ code: "EACCES" }), false);
  assert.equal(isMissingPathError(new SyntaxError("invalid JSON")), false);
});

test("the last valid rename after the metadata window wins", () => {
  const lines = [
    ...Array<string>(METADATA_SOFT_LINE_LIMIT).fill('{"type":"user"}'),
    '{"type":"custom-title","customTitle":"First"}',
    '{"type":"custom-title","customTitle":" New name "}',
    '{"type":"custom-title","customTitle":" "}',
    '{"type":"user","message":{"customTitle":"Ignore"}}',
    '{"type":"custom-title","customTitle":',
  ];
  assert.deepEqual(lines.map(readCustomTitle).filter(Boolean), [
    "First",
    "New name",
  ]);
});

test("scan finds a late rename, ignores incomplete lines and supports cancellation", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "claudecast-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "session.jsonl");
  const messages = '{"type":"assistant"}\n'.repeat(5000);
  await writeFile(
    path,
    messages +
      '{"type":"custom-title","customTitle":"Latest"}\n' +
      messages +
      '{"customTitle":',
  );
  const controller = new AbortController();
  assert.equal(await latestSessionTitle(path, controller.signal), "Latest");
  controller.abort();
  assert.equal(await latestSessionTitle(path, controller.signal), undefined);
});

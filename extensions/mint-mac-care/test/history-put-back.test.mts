import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// DZG-912 review 12-03 C-F18: a double ↵ sent two undo.execute, and the selection landed on the next batch.
const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-history.tsx"), "utf8");
const load = async () => (await import("../src/put-back-guard.ts").catch(() => ({}))) as Record<string, any>;

test("F18: a second Put It Back while one runs is refused, and the guard opens again after it ends or fails", async () => {
  const { putBackGuard } = await load();
  assert.equal(typeof putBackGuard, "function", "putBackGuard is missing");
  const changes: boolean[] = [];
  const guard = putBackGuard((busy: boolean) => changes.push(busy));
  let sent = 0;
  let release: () => void = () => {};
  const first = guard.run(
    () =>
      new Promise<void>((resolve) => {
        sent += 1;
        release = resolve;
      }),
  );
  const second = guard.run(async () => {
    sent += 1;
  });
  assert.equal(await second, false, "the double ↵ is refused");
  release();
  assert.equal(await first, true);
  assert.equal(sent, 1);
  await assert.rejects(
    guard.run(async () => Promise.reject(new Error("boom"))),
    /boom/,
  );
  assert.equal(await guard.run(async () => {}), true, "a failure frees the guard");
  assert.deepEqual(changes.slice(0, 2), [true, false]);
});

test("F18: Put It Back is not drawn while one runs, and runs through the guard", () => {
  assert.match(src, /putBackGuard\(/);
  assert.match(src, /\{busy \? null : \(\s*<Action title="Put It Back"/);
});

test("F18: the newest batch is selected once; after a put back the selection leaves the batches", () => {
  assert.match(src, /preselected\.current/);
  assert.match(src, /id=\{`row:\$\{index\}`\}/);
  assert.match(src, /setPutBackFirst\(rows\.length \? "row:0" : undefined\)/);
});

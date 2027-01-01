import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as cli from "../src/mint-cli.ts";

// VM walk 4, 12-03, O-1: Mint History's "Can be put back" was listed at 01:06 and 01:34 and missing from the reads at
// 01:13 and 01:31, with Mint's journal holding its runs throughout. The two reads without it were taken 2 to 6 s after
// opening (walk/V6-hist2, walk/S5-sonoma), the two with it 20 to 22 s after (walk/V6-MintHistory-b, walk/S5b-sonoma).
// "Everything Mint did" is drawn at once from the kept answer; "Can be put back" only from a fresh undo.list, which
// with Mint quit took 20 to 27 s, and nothing on screen said it was coming. A failed undo.list dropped the section in
// silence, and its 30 s limit sat under what mint-cli may spend checking Mint.app before Mint is asked (up to 48 s;
// 35 s measured cold in walk 2, raycast-store-1203b R1).

const src = readFileSync(join(import.meta.dirname, "..", "src", "mint-history.tsx"), "utf8");
const load = async () => (await import("../src/put-back-guard.ts").catch(() => ({}))) as Record<string, any>;
const runMintSurface = cli.runMintSurface as (...args: unknown[]) => Promise<any>;
/** History's request, as `mint-history.tsx` sends it. */
const UNDO_LIST = { action: "undo.list" };

/** A stand-in for mint-cli: a shell script in a folder of its own. */
function fakeCLI(body: string): { path: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "mint-put-back-"));
  const path = join(dir, "mint-cli");
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return { path, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** History's undo.list through the real `runMintSurface` (an unsigned stand-in allowed), and how it ended. */
async function askUndoList(path: string, timeout: number): Promise<{ data?: { items: unknown[] }; error?: Error }> {
  return runMintSurface(path, UNDO_LIST, timeout, undefined, async () => true).then(
    (data: { items: unknown[] }) => ({ data }),
    (error: Error) => ({ error }),
  );
}

const BATCH = {
  id: "B1",
  kind: "journal",
  timestamp: "2026-12-03T01:00:30Z",
  trigger: "declutter",
  folderPath: "/Users/person/Documents",
  operationCount: 1,
  totalBytes: 1_400_000,
  fileNames: ["Concert tickets.pdf"],
};

const envelope = (fields: Record<string, unknown>) =>
  JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: "undo.list", ...fields });

test("O-1: while undo.list is out and has never answered, History's top row says Mint is still reading", async () => {
  const { putBackTop } = await load();
  assert.equal(typeof putBackTop, "function", "putBackTop is missing");
  // usePromise's first state, and a retry after a failure: still asking.
  assert.deepEqual(putBackTop({ isLoading: true }, false), { show: "reading" });
  assert.deepEqual(putBackTop({ isLoading: true, error: new Error("x") }, false), { show: "reading" });
  // A re-read (⌘R, after a Put It Back) keeps the runs it has.
  assert.deepEqual(putBackTop({ isLoading: true, data: { items: [BATCH] } }, false), { show: "runs" });
  assert.deepEqual(putBackTop({ isLoading: false, data: { items: [] } }, false), { show: "nothing" });
});

test("O-1: History draws one reading row while either read is out, and the section's state from putBackTop", () => {
  assert.match(src, /const canPutBack = putBackTop\(undo, ranOutOfTime\(undo\.error\)\);/);
  assert.match(src, /const batches = canPutBack\.show === "runs" \? \(?undo\.data\?\.items \?\? \[\]\)? : \[\];/);
  // One row, whichever read is still out: the history's (nothing kept yet) or what can be put back.
  assert.match(
    src,
    /\{canPutBack\.show === "reading" \|\| \(!error && isLoading && rows\.length === 0\) \? \(\s*<AskingMintRow title="Reading what Mint did…" \/>/,
  );
  assert.equal(src.split('title="Reading what Mint did…"').length - 1, 1, "one reading row, not two");
  // A failed read keeps its section, with the words and Retry, instead of dropping it, whatever the history read did
  // (round 12, VM walk 5 F3: with both failed, Raycast drew no page over the kept rows and the section was gone).
  assert.match(src, /\{canPutBack\.show === "failed" \? \(\s*<List\.Section title="Can be put back">/);
  assert.match(src, /title=\{canPutBack\.text\}/);
  assert.match(src, /actions=\{<RetryActions onRetry=\{error \? refresh : undo\.revalidate\} \/>\}/);
  assert.match(
    src,
    /title=\{canPutBack\.show === "runs" \|\| canPutBack\.show === "failed" \? "Everything Mint did" : undefined\}/,
  );
});

test("O-1: History asks undo.list with the cold-read limit, and the look ends with its view", async () => {
  // Mac Status's reads wait this long for the same reason (status-cold-reads.test.mts holds COLD_READ_MS above
  // mint-cli's own signature bound); History's undo.list waited 30 s and ran on after its view had gone.
  assert.match(
    src,
    /runMintSurface<UndoListResponse>\(path, \{ action: "undo\.list" \}, COLD_READ_MS, putBackEnd\.current\?\.signal\)/,
  );
  assert.match(src, /\{\s*abortable: putBackEnd[,\s]/);
  assert.ok(!src.includes('{ action: "undo.list" }, 30_000)'), "History still asks undo.list with 30 s");
  // undo.list is a look runMintSurface ends on its signal, so closing History ends it.
  assert.equal(cli.isLookAction("undo.list"), true);
  // The same request through the real path, as History sends it: Mint's runs are the section.
  const { putBackTop } = await load();
  assert.equal(typeof putBackTop, "function", "putBackTop is missing");
  const fake = fakeCLI(`printf '%s' '${envelope({ ok: true, items: [BATCH] })}'`);
  try {
    const read = await askUndoList(fake.path, cli.COLD_READ_MS);
    assert.equal(read.error, undefined);
    assert.deepEqual(putBackTop({ ...read, isLoading: false }, false), { show: "runs" });
  } finally {
    fake.done();
  }
});

test("O-1 bounds: Mint refuses undo.list → the section says Mint's own words", async () => {
  const { putBackTop } = await load();
  assert.equal(typeof putBackTop, "function", "putBackTop is missing");
  const fake = fakeCLI(`printf '%s' '${envelope({ ok: false, error: "The journal is busy. Try again." })}'\nexit 1`);
  try {
    const { error } = await askUndoList(fake.path, 5_000);
    assert.ok(error instanceof Error);
    assert.equal(cli.ranOutOfTime(error), false);
    assert.deepEqual(putBackTop({ isLoading: false, error }, cli.ranOutOfTime(error)), {
      show: "failed",
      text: "The journal is busy. Try again.",
    });
  } finally {
    fake.done();
  }
});

test("O-1 bounds: undo.list gets no answer in its time → the section says the Mac is busy", async () => {
  const { putBackTop } = await load();
  assert.equal(typeof putBackTop, "function", "putBackTop is missing");
  const fake = fakeCLI("exec /bin/sleep 30");
  try {
    const started = Date.now();
    const { error } = await askUndoList(fake.path, 400);
    assert.ok(Date.now() - started < 5_000, "the limit ended it");
    assert.equal(cli.ranOutOfTime(error), true);
    assert.deepEqual(putBackTop({ isLoading: false, error }, true), {
      show: "failed",
      text: "Your Mac is busy right now. Try again in a moment.",
    });
  } finally {
    fake.done();
  }
});

test("O-1 bounds: mint-cli could not start Mint or check it → the section says mint-cli's words, or Mint's generic line", async () => {
  const { putBackTop } = await load();
  assert.equal(typeof putBackTop, "function", "putBackTop is missing");
  // Mint quit is the normal case (mint-cli starts it headless); these are the ways that start fails.
  const busy = fakeCLI("echo 'Your Mac is busy right now. Try again in a moment.' >&2\nexit 5");
  const silent = fakeCLI("exit 1");
  try {
    for (const [fake, words] of [
      [busy, "Your Mac is busy right now. Try again in a moment."],
      [silent, "This did not finish. Try again in a moment."],
    ] as const) {
      const { error } = await askUndoList(fake.path, 5_000);
      assert.deepEqual(putBackTop({ isLoading: false, error }, cli.ranOutOfTime(error)), {
        show: "failed",
        text: words,
      });
    }
  } finally {
    busy.done();
    silent.done();
  }
});

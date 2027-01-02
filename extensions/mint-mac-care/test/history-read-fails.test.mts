import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as cli from "../src/mint-cli.ts";
import { STATUS_WORDS } from "../src/mint-model.ts";

// VM walk 5, 12-03, F3 (`/Volumes/MintVMs/runs/raycast-store-1203e/REPORT.md`): with every codesign stopped for 75 s,
// both of History's reads failed (mint-cli logged could_not_check at 40 s). The person saw "Everything Mint did" (the
// kept rows) and Raycast's own toast, "Failed to fetch latest data · Your Mac is busy right now. Try again in a
// moment.", gone within 4 s: no "Can be put back", no Retry, ↵ was Open Mint, with two runs Mint could put back.
//
// These tests open the real History view (`src/mint-history.tsx`, compiled by `view-render-hook.mjs`) with each read's
// state as @raycast/utils holds it, and read what Raycast draws from the elements it returns. The errors are real: each
// comes from `runMintSurface` (the function `runParity` and History's undo.list call) and a stand-in mint-cli.

register("./view-render-hook.mjs", import.meta.url);
const stub = (await import("./raycast-view-stub.mjs")) as { scene: Scene };
const view = (await import("../src/mint-history.tsx" as string)) as { default: () => Element };
const runMintSurface = cli.runMintSurface as (...args: unknown[]) => Promise<any>;

type Element = { type: ((props: any) => Element) & { name: string }; props: Record<string, any> };
type Read = { data?: unknown; error?: Error; isLoading: boolean; revalidate?: () => void };
type Scene = {
  reads: Record<string, Read>;
  calls: Record<
    string,
    { options?: { onError?: (error: Error) => unknown; failureToastOptions?: { title?: string } } }
  >;
  toasts: Array<{ title?: string; message?: string; style?: string; primaryAction?: Action }>;
};
type Action = { title: string; onAction: (toast?: { hide: () => void }) => void };
type Row = { id?: string; section?: string; title: string; subtitle?: string; enter?: Action };
/** What Raycast draws: the rows, by section, the empty page when there is no row, and ↵ on the selected row. */
type Screen = { rows: Row[]; empty?: { title: string; description?: string; enter?: Action }; enter?: Action };

/** I21 (`output/raycast-release-2026-12/WORDS-FOR-YUKUN.md`), the approved heading of a read Mint did not answer in time. */
const I21 = "Taking longer than usual";
const HISTORY_FAILED = "History not loaded yet";
const RAYCAST_DEFAULT = "Failed to fetch latest data";

// --- What Raycast draws from History's elements ------------------------------------------------------------------

/** The first action a row's panel lists, which ↵ runs. `RetryActions` lists Retry first (asserted below). */
function firstAction(actions: Element | undefined): Action | undefined {
  if (!actions) return undefined;
  if (actions.type.name === "RetryActions") return { title: "Retry", onAction: actions.props.onRetry };
  for (const child of [actions.props.children].flat(Infinity) as Array<Element | null | false>) {
    if (!child) continue;
    if (child.type.name === "Action") return { title: child.props.title, onAction: child.props.onAction };
    if (child.type.name === "Action.ShowInFinder") return { title: "Show in Finder", onAction: () => {} };
    if (child.type.name === "ActionPanel.Section") return firstAction(child);
  }
  return undefined;
}

function walk(node: unknown, section: string | undefined, screen: Screen) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach((child) => walk(child, section, screen));
  const element = node as Element;
  const name = element.type.name;
  if (name === "List.Section") return walk(element.props.children, element.props.title, screen);
  if (name === "List.Item") {
    const { id, title, subtitle, actions } = element.props;
    return void screen.rows.push({ id, section, title, subtitle, enter: firstAction(actions) });
  }
  if (name === "AskingMintRow") {
    return void screen.rows.push({ id: "asking-mint", section, title: element.props.title, enter: undefined });
  }
  if (name === "List.EmptyView") {
    const { title, description, actions } = element.props;
    return void (screen.empty = { title, description, enter: firstAction(actions) });
  }
  throw new Error(`History draws an element this test does not read: ${name}`);
}

/** Opens Mint History with these two reads and returns what Raycast draws. */
function open(history: Read, undo: Read): Screen {
  stub.scene.reads = { useCachedPromise: history, usePromise: undo };
  stub.scene.calls = {};
  const command = view.default();
  const list = command.type(command.props);
  assert.equal(list.type.name, "List");
  const screen: Screen = { rows: [] };
  walk(list.props.children, undefined, screen);
  // Raycast draws List.EmptyView only when the list has no row; the selected row is the one named, else the first.
  if (screen.rows.length) screen.empty = undefined;
  const selected = screen.rows.find((row) => row.id === list.props.selectedItemId) ?? screen.rows[0];
  screen.enter = selected ? selected.enter : screen.empty?.enter;
  return screen;
}

/**
 * The toast a failed read shows: the view's own (`onError`), else @raycast/utils' default, "Failed to fetch latest
 * data" with the error's message (`node_modules/@raycast/utils/dist/module.js`, `handleError`; asserted below).
 */
async function toastFor(hook: "useCachedPromise" | "usePromise", error: Error) {
  const options = stub.scene.calls[hook]?.options;
  stub.scene.toasts = [];
  if (options?.onError) {
    await options.onError(error);
    return stub.scene.toasts;
  }
  return [{ title: options?.failureToastOptions?.title ?? RAYCAST_DEFAULT, message: error.message }];
}

// --- Real answers and failures ------------------------------------------------------------------------------------

/** A stand-in for mint-cli: a shell script in a folder of its own. */
function fakeCLI(body: string): { path: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "mint-history-fails-"));
  const path = join(dir, "mint-cli");
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return { path, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** One request as History sends it, through the real `runMintSurface` (the stand-in allowed), and how it ended. */
async function ask(body: string, request: Record<string, unknown>, timeout = 5_000) {
  const fake = fakeCLI(body);
  try {
    return await runMintSurface(fake.path, request, timeout, undefined, async () => true).then(
      (data: unknown) => ({ data, error: undefined }),
      (error: Error) => ({ data: undefined, error }),
    );
  } finally {
    fake.done();
  }
}

const HISTORY_LIST = { action: "history.list", limit: 200 };
const UNDO_LIST = { action: "undo.list" };
const envelope = (action: string, fields: Record<string, unknown>) =>
  `printf '%s' '${JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action, ...fields })}'`;
/** VM walk 5: mint-cli could not finish checking Mint.app (`SurfaceCommand.swift`, `couldNotCheckMessage`), exit 5. */
const COULD_NOT_CHECK = `echo '${STATUS_WORDS.busy}' >&2\nexit 5`;

const BATCH = {
  id: "B1",
  kind: "journal",
  timestamp: "2026-12-03T01:00:30Z",
  trigger: "declutter",
  folderPath: "/Users/person/Downloads",
  operationCount: 1,
  totalBytes: 1_800_000,
  fileNames: ["Concert tickets.pdf"],
};
/** What the last opening kept: one organize run and one memory release. */
const KEPT = {
  organize: [{ date: "2026-12-03T00:40:00Z", filesMoved: 12, folderCount: 2 }],
  memory: [{ date: "2026-12-02T22:10:00Z", freedBytes: 900_000_000, quitCount: 2, wasAutomatic: true }],
};
const KEPT_TITLES = ["12 files organized", "900 MB of memory freed"];

/** Each read's states, from real answers: answered, and failed with and without kept rows. */
async function reads() {
  const historyAnswer = await ask(envelope("history.list", { ok: true, ...KEPT }), HISTORY_LIST);
  const historyNothing = await ask(envelope("history.list", { ok: true }), HISTORY_LIST);
  const undoAnswer = await ask(envelope("undo.list", { ok: true, items: [BATCH] }), UNDO_LIST);
  const undoNothing = await ask(envelope("undo.list", { ok: true, items: [] }), UNDO_LIST);
  const historyFailed = await ask(COULD_NOT_CHECK, HISTORY_LIST);
  const undoFailed = await ask(COULD_NOT_CHECK, UNDO_LIST);
  for (const answered of [historyAnswer, historyNothing, undoAnswer, undoNothing])
    assert.equal(answered.error, undefined);
  for (const failed of [historyFailed, undoFailed]) assert.ok(failed.error instanceof Error);
  return {
    history: {
      answered: { data: historyAnswer.data, isLoading: false },
      nothing: { data: historyNothing.data, isLoading: false },
      // useCachedPromise keeps its last answer through a failure (keepPreviousData); the first opening has none.
      failedKept: { data: historyAnswer.data, error: historyFailed.error, isLoading: false },
      failedBare: { data: undefined, error: historyFailed.error, isLoading: false },
    },
    undo: {
      answered: { data: undoAnswer.data, isLoading: false },
      nothing: { data: undoNothing.data, isLoading: false },
      // usePromise keeps no answer after an error.
      failed: { data: undefined, error: undoFailed.error, isLoading: false },
    },
  };
}

const titles = (screen: Screen, section?: string) =>
  screen.rows.filter((row) => row.section === section).map((row) => row.title);
const spy = () => {
  const fn = () => void (fn.calls += 1);
  fn.calls = 0;
  return fn;
};

// --- The model of Raycast this test reads by ----------------------------------------------------------------------

test("F3: the model matches Raycast: utils' default toast, and RetryActions lists Retry first", () => {
  const utils = readFileSync(new URL("../node_modules/@raycast/utils/dist/module.js", import.meta.url), "utf8");
  assert.match(utils, /if \(latestOnError\.current\) try \{\s*await latestOnError\.current\(normalizedError\);/);
  assert.match(utils, /title: "Failed to fetch latest data",/);
  const retry = readFileSync(new URL("../src/confirm-in-mint.tsx", import.meta.url), "utf8");
  assert.match(
    retry,
    /export function RetryActions\(\{ onRetry \}: \{ onRetry: \(\) => void \}\) \{\s*return \(\s*<ActionPanel>\s*<Action title="Retry" icon=\{Icon\.ArrowClockwise\} onAction=\{onRetry\} \/>/,
  );
  // I21 is the heading MintBusy's page already shows (`missing-mint.tsx`).
  assert.match(readFileSync(new URL("../src/missing-mint.tsx", import.meta.url), "utf8"), new RegExp(`## ${I21}`));
});

// --- The cases, with kept rows present and absent ----------------------------------------------------------------

test("F3 both answer: Can be put back lists Mint's runs above everything Mint did", async () => {
  const { history, undo } = await reads();
  const kept = open(history.answered, undo.answered);
  assert.deepEqual(titles(kept, "Can be put back").length, 1);
  assert.deepEqual(titles(kept, "Everything Mint did"), KEPT_TITLES);
  assert.equal(kept.enter?.title, "Put It Back");
  const bare = open(history.nothing, undo.answered);
  assert.equal(titles(bare, "Can be put back").length, 1);
  assert.deepEqual(titles(bare, "Everything Mint did"), []);
  // Nothing done and nothing to put back: History's own empty page.
  assert.equal(open(history.nothing, undo.nothing).empty?.title, "Nothing yet");
});

test("F3 only undo.list fails: Can be put back stays with why and ↵ Retry; kept rows stay; no toast", async () => {
  const { history, undo } = await reads();
  for (const [historyRead, rowsBelow] of [
    [history.answered, KEPT_TITLES],
    [history.nothing, []],
  ] as const) {
    const again = spy();
    const screen = open(historyRead, { ...undo.failed, revalidate: again });
    assert.deepEqual(titles(screen, "Can be put back"), [STATUS_WORDS.busy]);
    assert.deepEqual(titles(screen, "Everything Mint did"), rowsBelow);
    assert.equal(screen.empty, undefined);
    assert.equal(screen.enter?.title, "Retry");
    screen.enter?.onAction();
    assert.equal(again.calls, 1, "↵ Retry reads undo.list again");
    // Its row says it: no toast over it.
    assert.deepEqual(await toastFor("usePromise", undo.failed.error!), []);
  }
});

test("F3 only history.list fails: kept rows stay, the runs stay, and the toast is History's own words", async () => {
  const { history, undo } = await reads();
  const kept = open(history.failedKept, undo.answered);
  assert.equal(titles(kept, "Can be put back").length, 1);
  assert.deepEqual(titles(kept, "Everything Mint did"), KEPT_TITLES);
  assert.equal(kept.enter?.title, "Put It Back");
  const [toast, ...more] = await toastFor("useCachedPromise", history.failedKept.error!);
  assert.equal(more.length, 0);
  assert.equal(toast.title, I21);
  assert.equal(toast.message, STATUS_WORDS.busy);
  // No kept rows, Mint's runs listed: Raycast cannot draw the page over rows, so the toast says it.
  const bare = open(history.failedBare, undo.answered);
  assert.equal(titles(bare, "Can be put back").length, 1);
  assert.equal(bare.empty, undefined);
  assert.equal((await toastFor("useCachedPromise", history.failedBare.error!))[0]?.title, I21);
});

test("F3 only history.list fails, nothing kept and nothing to put back: its own page says so, with Retry", async () => {
  const { history, undo } = await reads();
  const refresh = spy();
  const screen = open({ ...history.failedBare, revalidate: refresh }, undo.nothing);
  assert.deepEqual(screen.rows, []);
  assert.equal(screen.empty?.title, I21);
  assert.equal(screen.empty?.description, STATUS_WORDS.busy);
  assert.equal(screen.enter?.title, "Retry");
  screen.enter?.onAction();
  assert.equal(refresh.calls, 1);
});

test("F3 both fail (VM walk 5): Can be put back stays with why and ↵ Retry reads both; kept rows stay", async () => {
  const { history, undo } = await reads();
  for (const [historyRead, rowsBelow] of [
    [history.failedKept, KEPT_TITLES],
    [history.failedBare, []],
  ] as const) {
    const readHistory = spy();
    const readUndo = spy();
    const screen = open({ ...historyRead, revalidate: readHistory }, { ...undo.failed, revalidate: readUndo });
    assert.deepEqual(titles(screen, "Can be put back"), [STATUS_WORDS.busy], "the section stays");
    assert.deepEqual(titles(screen, "Everything Mint did"), rowsBelow);
    assert.equal(screen.enter?.title, "Retry", "↵ is Retry, not Open Mint");
    screen.enter?.onAction();
    assert.deepEqual([readHistory.calls, readUndo.calls], [1, 1], "one ↵ reads both again");
    // One toast at most, and it is History's own.
    const toasts = [
      ...(await toastFor("useCachedPromise", historyRead.error!)),
      ...(await toastFor("usePromise", undo.failed.error!)),
    ];
    assert.deepEqual(
      toasts.map((toast) => [toast.title, toast.message]),
      [[I21, STATUS_WORDS.busy]],
    );
  }
});

// --- Every way a read fails, one line each -----------------------------------------------------------------------

test("F3 bounds: each way a read fails says its own words, on the row and on History's page and toast", async () => {
  const { history, undo } = await reads();
  const sleeps = "exec /bin/sleep 30";
  const ways = [
    // [how, mint-cli's script, timeout, the put-back row, History's heading, History's line]
    ["mint-cli could not check Mint", COULD_NOT_CHECK, 5_000, STATUS_WORDS.busy, I21, STATUS_WORDS.busy],
    ["no answer in its time", sleeps, 400, STATUS_WORDS.busy, I21, STATUS_WORDS.busy],
    [
      "Mint refused",
      `${envelope("surface", { ok: false, error: "The journal is busy. Try again." })}\nexit 1`,
      5_000,
      "The journal is busy. Try again.",
      HISTORY_FAILED,
      "The journal is busy. Try again.",
    ],
    [
      "mint-cli said nothing",
      "exit 1",
      5_000,
      "This did not finish. Try again in a moment.",
      HISTORY_FAILED,
      "This did not finish. Try again in a moment.",
    ],
  ] as const;
  for (const [how, body, timeout, rowWords, heading, line] of ways) {
    const undoError = (await ask(body, UNDO_LIST, timeout)).error;
    const historyError = (await ask(body, HISTORY_LIST, timeout)).error;
    assert.ok(undoError && historyError, how);
    const row = open(history.answered, { error: undoError, isLoading: false });
    assert.deepEqual(titles(row, "Can be put back"), [rowWords], how);
    const page = open({ error: historyError, isLoading: false }, undo.nothing);
    assert.deepEqual([page.empty?.title, page.empty?.description], [heading, line], how);
    const [toast] = await toastFor("useCachedPromise", historyError);
    assert.deepEqual([toast?.title, toast?.message], [heading, line], how);
    assert.deepEqual(await toastFor("usePromise", undoError), [], how);
  }
});

test("F3 bounds: no read retries by itself; the toast's Retry is the person's", async () => {
  const { history, undo } = await reads();
  const readHistory = spy();
  const readUndo = spy();
  open({ ...history.failedKept, revalidate: readHistory }, { ...undo.failed, revalidate: readUndo });
  const [toast] = await toastFor("useCachedPromise", history.failedKept.error!);
  await toastFor("usePromise", undo.failed.error!);
  assert.deepEqual([readHistory.calls, readUndo.calls], [0, 0], "a failure asks nothing again");
  assert.equal(toast.primaryAction?.title, "Retry");
  toast.primaryAction?.onAction({ hide: () => {} });
  assert.equal(readHistory.calls, 1);
  // The hooks are given no retry of their own.
  for (const hook of ["useCachedPromise", "usePromise"]) {
    const options = (stub.scene.calls[hook]?.options ?? {}) as Record<string, unknown>;
    assert.deepEqual(
      Object.keys(options).filter((key) => /retry|interval|poll/i.test(key)),
      [],
      hook,
    );
  }
});

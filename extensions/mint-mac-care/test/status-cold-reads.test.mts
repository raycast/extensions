import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import * as cli from "../src/mint-cli.ts";
import * as model from "../src/mint-model.ts";

// VM walk 12-03 V-F1: with Mint quit, View Mac Status never showed its Files rows or an Auto Care state. Each read is a
// `mint-cli surface` process, and mint-cli checks Mint.app's signature before every request. In the guest four checks
// ran side by side: 10 s, ended, then 21 s more (walk/W1-quit-c/ps.txt). Mac Status ended autocare.list,
// organize.folders and access.check at its 30 s limit, a second before they would have answered; memory.scan (60 s)
// came back at 31 s. Nothing said what was missing.

const src = (file: string) => readFileSync(join(import.meta.dirname, "..", "src", file), "utf8");
const surfaceSwift = new URL("../../../MintCLI/SurfaceCommand.swift", import.meta.url);
const anyOf = (module: object, name: string) => (module as Record<string, unknown>)[name];

/** A stand-in for mint-cli: a shell script in a folder of its own. */
function fakeCLI(body: string): { path: string; done: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "mint-cold-read-"));
  const path = join(dir, "mint-cli");
  writeFileSync(path, `#!/bin/sh\n${body}\n`);
  chmodSync(path, 0o755);
  return { path, done: () => rmSync(dir, { recursive: true, force: true }) };
}

/** Mint's autocare.list answer, shaped as the VM's (`evidence/reads/par4-autocare.list.json`), with what Mac Status reads. */
function careAnswer(folders: Array<{ path: string; enabled: boolean }>): string {
  return JSON.stringify({
    action: "autocare.list",
    automationAllowed: true,
    capability: "surface.v1",
    folders,
    language: "en",
    memory: { available: true, enabled: false, threshold: 92 },
    ok: true,
    schedule: [],
    schemaVersion: 2,
    tasks: [],
  });
}

test(
  "V-F1: Mac Status waits for a read longer than mint-cli may spend checking Mint.app's signature",
  { skip: existsSync(surfaceSwift) ? false : "Mint's sources are not in this copy (the Store's)" },
  () => {
    const limit = anyOf(cli, "COLD_READ_MS");
    assert.equal(typeof limit, "number", "COLD_READ_MS is missing");
    // MintAppSignatureCheck (DZG-1131): one codesign with the whole checkBudget; a run that runs out is ended with
    // up to stopGrace more (SIGTERM and 2 s, then SIGKILL and 2 s).
    const swift = readFileSync(surfaceSwift, "utf8");
    const seconds = (name: string) => Number(new RegExp(`static let ${name}: TimeInterval = (\\d+)`).exec(swift)?.[1]);
    const budget = seconds("checkBudget");
    const grace = seconds("stopGrace");
    assert.ok(budget > 0 && grace > 0, "the two bounds are read from SurfaceCommand.swift");
    const signatureBound = (budget + grace) * 1000;
    // The request itself: with Mint running, all four answered within one second (walk/W1-run-a/ps.txt).
    assert.ok(
      (limit as number) >= signatureBound + 5_000,
      `limit ${limit} ms < mint-cli's own ${signatureBound} ms + 5 s`,
    );
  },
);

test("V-F1: Mac Status asks Mint for its folders and Auto Care in one read, each with the cold limit", () => {
  const status = src("mint-status.tsx");
  // autocare.list carries the same folders (NativeCLIAction.swift: both answer output(config.managedFolders)).
  assert.ok(!status.includes('action: "organize.folders"'), "Mac Status still asks organize.folders on its own");
  for (const action of ["autocare.list", "memory.scan", "access.check"]) {
    assert.ok(status.includes(`{ action: "${action}" }, COLD_READ_MS)`), `${action} is not asked with COLD_READ_MS`);
  }
  // The view draws each read's state from these, so no row waits on "…" once its read has ended.
  for (const wiring of [
    "const folderList = statusFolders(care.data);",
    'statusPlaceholder("folders", care, ranOutOfTime(care.error))',
    'statusPlaceholder("memory", memory, ranOutOfTime(memory.error))',
    "!care.data ? waitingText(careRead)",
    "waitingText(readPhase(memory))",
    "locked={locked || !care.data}",
    "title={STATUS_WORDS.tryAgain}",
    // A folder's dry run that gets no answer says so too: its count reads "—", its pane the words.
    "failed: ranOutOfTime(error)",
    'text: countFailed ? "—" : folderStatus(toSort)',
  ]) {
    assert.ok(status.includes(wiring), wiring);
  }
});

test("V-F1: a read Mint never answers ends with what to do next, not '…' for ever", async () => {
  const runMintSurface = cli.runMintSurface as (...args: unknown[]) => Promise<unknown>;
  const fake = fakeCLI("exec /bin/sleep 30");
  try {
    const started = Date.now();
    const error = (await runMintSurface(fake.path, { action: "autocare.list" }, 400, undefined, async () => true).then(
      () => undefined,
      (failure: unknown) => failure,
    )) as Error;
    assert.ok(Date.now() - started < 5_000, "the limit ended it");
    const ranOutOfTime = anyOf(cli, "ranOutOfTime") as ((error: unknown) => boolean) | undefined;
    assert.equal(typeof ranOutOfTime, "function", "ranOutOfTime is missing");
    assert.equal(ranOutOfTime!(error), true, `ran out of time: ${error?.message}`);

    const readPhase = anyOf(model, "readPhase") as ((read: unknown) => string) | undefined;
    const statusPlaceholder = anyOf(model, "statusPlaceholder") as
      | ((what: "folders" | "memory", read: unknown, timedOut: boolean) => { title: string; text: string } | undefined)
      | undefined;
    const waitingText = anyOf(model, "waitingText") as ((phase: string) => string) | undefined;
    assert.equal(typeof readPhase, "function", "readPhase is missing");
    assert.equal(typeof statusPlaceholder, "function", "statusPlaceholder is missing");
    assert.equal(typeof waitingText, "function", "waitingText is missing");

    const failed = { data: undefined, error, isLoading: false };
    assert.equal(readPhase!(failed), "failed");
    // Auto Care's tags and the idle figure: unknown, not still asking.
    assert.equal(waitingText!(readPhase!(failed)), "—");
    // The Files section: a row that says it, and what to do next.
    const files = statusPlaceholder!("folders", failed, true);
    assert.deepEqual(files, {
      title: "Mint could not list its folders",
      text: "Your Mac is busy right now. Try again in a moment.",
    });
    assert.deepEqual(statusPlaceholder!("memory", failed, true), {
      title: "Mint could not read memory",
      text: "Your Mac is busy right now. Try again in a moment.",
    });

    // While it is still asked, and after a retry starts again, it waits.
    assert.equal(readPhase!({ data: undefined, error: undefined, isLoading: true }), "asking");
    assert.equal(readPhase!({ data: undefined, error, isLoading: true }), "asking");
    assert.equal(waitingText!("asking"), "…");
    assert.equal(
      statusPlaceholder!("folders", { data: undefined, error: undefined, isLoading: true }, false),
      undefined,
    );
  } finally {
    fake.done();
  }
});

test("V-F1: Mint's own words when it gave up checking are what the row says", async () => {
  const runMintSurface = cli.runMintSurface as (...args: unknown[]) => Promise<unknown>;
  // mint-cli's couldNotCheckMessage, on stderr with exit 5 (SurfaceCommand.run).
  const fake = fakeCLI("echo 'Your Mac is busy right now. Try again in a moment.' >&2\nexit 5");
  try {
    const error = (await runMintSurface(fake.path, { action: "memory.scan" }, 5_000, undefined, async () => true).then(
      () => undefined,
      (failure: unknown) => failure,
    )) as Error;
    const ranOutOfTime = anyOf(cli, "ranOutOfTime") as (error: unknown) => boolean;
    assert.equal(ranOutOfTime(error), false);
    const statusPlaceholder = anyOf(model, "statusPlaceholder") as (
      what: "folders" | "memory",
      read: unknown,
      timedOut: boolean,
    ) => { title: string; text: string } | undefined;
    assert.deepEqual(statusPlaceholder("memory", { data: undefined, error, isLoading: false }, false), {
      title: "Mint could not read memory",
      text: "Your Mac is busy right now. Try again in a moment.",
    });
  } finally {
    fake.done();
  }
});

test("V-F1: a slow answer comes back inside the limit, and its folders are the Files rows", async () => {
  const runMintSurface = cli.runMintSurface as (...args: unknown[]) => Promise<unknown>;
  const dir = mkdtempSync(join(tmpdir(), "mint-cold-folders-"));
  // Slow, as a cold read is: Mint answers after its signature check.
  const fake = fakeCLI(
    `/bin/sleep 1\nprintf '%s' '${careAnswer([
      { path: join(dir, "Downloads"), enabled: true },
      { path: join(dir, "Old"), enabled: false },
    ])}'`,
  );
  try {
    const limit = anyOf(cli, "COLD_READ_MS") as number;
    const answer = (await runMintSurface(
      fake.path,
      { action: "autocare.list" },
      limit,
      undefined,
      async () => true,
    )) as {
      folders?: Array<{ path: string; enabled?: boolean }>;
    };
    const statusFolders = anyOf(model, "statusFolders") as
      ((care: unknown) => Array<{ path: string }> | undefined) | undefined;
    assert.equal(typeof statusFolders, "function", "statusFolders is missing");
    assert.deepEqual(
      statusFolders!(answer)?.map((folder) => folder.path),
      [join(dir, "Downloads")],
    );
    // No answer yet: no rows, so the section asks or says it failed.
    assert.equal(statusFolders!(undefined), undefined);
    const readPhase = anyOf(model, "readPhase") as (read: unknown) => string;
    assert.equal(readPhase({ data: answer, error: undefined, isLoading: false }), "answered");
    // A kept answer stays drawn while a read behind it fails.
    assert.equal(readPhase({ data: answer, error: new Error("x"), isLoading: false }), "answered");
  } finally {
    fake.done();
    rmSync(dir, { recursive: true, force: true });
  }
});

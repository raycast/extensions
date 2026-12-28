// Free Disk's runs and figures after Yukun's recording of 2026-11-23 (00:25:17, DZG-912): a delete that read
// "0 of 104" and was forgotten on leaving, an Optimizable scan seen only as a small "Scanning…", and a header from
// the Disk page of 11-20. Each test calls what the commands draw or decide.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  START_GRACE_MS,
  cleanOutcome,
  expectedCleanSeconds,
  isRunning,
  parseDiskRun,
  runPhase,
  runningRows,
  type DiskRun,
} from "../src/disk-run.ts";
import { processRuns, runMintSurfaceToFile, savedSurfaceAnswer } from "../src/mint-cli.ts";
import { bucketPicture, type Bucket } from "../src/mint-panes.ts";
import { runFraction } from "../src/progress-estimate.ts";
import { diskSource, pageOptimizable, scanTimeOf } from "../src/recent-answer.ts";
import { listSVG, lookStripSVG } from "../src/mint-visuals.ts";

const GREEN = "#30D158";
const BLUE = "#0A84FF";
const lit = (svg: string, color: string) => svg.split(`fill="${color}"`).length - 1;
/** The SVG inside a pane's markdown image. */
const drawn = (markdown: string) =>
  Buffer.from(markdown.match(/base64,([^?)]+)/)?.[1] ?? "", "base64").toString("utf8");

/** Mint's answer to a 104-row delete, as `disk.clean` writes it. */
const answer = (data: Record<string, unknown>) =>
  JSON.stringify({ schemaVersion: 2, capability: "surface.v1", action: "disk.clean", ok: true, ...data });

const run = (over: Partial<DiskRun> = {}): DiskRun => ({
  token: "8F2B1C4E-0000-4000-8000-000000000001",
  key: "safeToClean",
  verb: "Deleting",
  rows: [
    { id: "A", path: "/Users/y/.cache/codex-runtimes", bytes: 1_713_631_232 },
    { id: "B", path: "/Users/y/Library/Preferences/.wrangler/logs", bytes: 522_274_880 },
    { id: "C", path: "/Users/y/github/TradingPlatform/.git/objects/pack", bytes: 13_739_043_523 },
  ],
  permanent: true,
  startedAt: 1_000_000,
  answerFile: "/nowhere/answer.json",
  ...over,
});

test("a delete's bar moves while Mint checks every row again, and its count when rows go", () => {
  // 104 rows: Mint asked each again for 16 s before the first went; she watched six of them.
  const expected = expectedCleanSeconds(104, 45);
  assert.ok(expected > 55 && expected < 70, `expected ${expected}`);
  const at6 = runFraction(0, 104, 6, expected);
  const at12 = runFraction(0, 104, 12, expected);
  assert.ok(at6 > 0.05, `the bar has moved at 6 s with nothing named yet: ${at6}`);
  assert.ok(at12 > at6, "and keeps moving");
  // Mint naming rows ahead of the forecast leads the bar; only its answer finishes it.
  assert.equal(runFraction(78, 104, 12, expected), 0.75);
  assert.ok(runFraction(104, 104, 30, expected) < 1);
  assert.ok(runFraction(0, 104, 600, expected) < 1);
  // The pane's bar is the run's share, no longer the group's still share of the whole.
  const pane = { appearance: "dark", value: "28.3 GB", label: "Deleting · 0 of 104", color: BLUE, rows: [] } as const;
  const still = listSVG({ ...pane, rows: [] });
  const early = listSVG({ ...pane, rows: [], progress: at6 });
  const later = listSVG({ ...pane, rows: [], progress: 0.75 });
  assert.equal(lit(still.svg, BLUE), 1, "only the label's dot without a bar");
  assert.ok(lit(early.svg, BLUE) > 2 && lit(later.svg, BLUE) > lit(early.svg, BLUE));
  const bucket: Bucket = {
    key: "safeToClean",
    title: "Safe to clean",
    color: BLUE,
    bytes: 100,
    entries: [{ id: "A", ids: ["A"], title: "Codex", path: "/a", bytes: 100 }],
  } as unknown as Bucket;
  const running = bucketPicture(bucket, [bucket], "dark", { running: "Deleting · 0 of 1", progress: 0.5 });
  const idle = bucketPicture(bucket, [bucket], "dark", { running: "Deleting · 0 of 1" });
  assert.ok(lit(drawn(running), BLUE) > lit(drawn(idle), BLUE), "the group's pane draws the run's share");
});

test("a delete survives its view: Mint's answer is in its file for the next opening", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mint-run-"));
  try {
    // A stand-in for mint-cli: answers after a moment, as `disk.clean` does, on its own output.
    const cli = join(dir, "mint-cli");
    writeFileSync(
      cli,
      `#!/bin/sh\nsleep 0.6\nprintf '%s' '${answer({ cleanedCount: 2, failedCount: 1, permanentlyDeletedBytes: 2_236_000_000, physicallyReclaimedBytes: 2_236_000_000, movedToTrashBytes: 0, blockedCount: 0, failures: [{ path: "/Users/y/github/TradingPlatform/.git/objects/pack", reason: "Git is working in this repository" }], nextSessionID: "NEXT" })}'\n`,
    );
    chmodSync(cli, 0o755);
    const file = join(dir, "runs", "answer.json");
    let pid: number | undefined;
    const request = runMintSurfaceToFile<{ cleanedCount: number }>(
      cli,
      { action: "disk.clean", sessionID: "S", itemIDs: ["A", "B", "C"], confirmed: true, permanent: true },
      file,
      10_000,
      (started) => (pid = started),
      async () => true,
    );
    // The view goes: what a later opening sees is the kept run, its process, and its file.
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.ok(pid && processRuns(pid), "the request's process runs on its own");
    const kept = run({ pid, answerFile: file, startedAt: Date.now() - 150 });
    assert.equal(
      runPhase(kept, Date.now(), (f) => (f === file ? readFileSync(f, "utf8") : undefined), processRuns).phase,
      "running",
    );
    const answered = await request;
    assert.equal(answered.cleanedCount, 2);
    const later = runPhase(
      kept,
      Date.now(),
      (f) => readFileSync(f, "utf8"),
      () => false,
    );
    assert.equal(later.phase, "ended");
    if (later.phase !== "ended") return;
    // What came back, and the row Mint kept is not struck.
    const outcome = cleanOutcome(kept.rows, later.answer, true);
    assert.deepEqual(outcome.done, ["A", "B"]);
    assert.deepEqual(outcome.receipt, { bytes: 2_236_000_000, text: "freed" });
    assert.match(outcome.problem ?? "", /^1 kept: Git is working/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("while a delete runs its rows are never offered again, and a run with no answer is let go", () => {
  const going = run({ pid: 4242, startedAt: 1_000_000 });
  const none = () => undefined;
  // Leaving and coming back 8 s later (0:37 → 0:39): Mint's last Scan lists the same rows under the same ids.
  assert.equal(runPhase(going, 1_008_000, none, () => true).phase, "running");
  const rows = runningRows(going);
  assert.equal(isRunning({ id: "B", path: "/elsewhere" }, rows), true);
  assert.equal(isRunning({ id: "Z", path: "/Users/y/.cache/codex-runtimes" }, rows), true);
  assert.equal(isRunning({ id: "Z", path: "/Users/y/Downloads/movie.mov" }, rows), false);
  // Its process gone without an answer (killed): lost, so the next opening asks Mint again.
  assert.equal(runPhase(going, 1_060_000, none, () => false).phase, "lost");
  // Written down before Mint's signature check: running a minute at most without a process.
  const starting = run({ startedAt: 1_000_000 });
  assert.equal(runPhase(starting, 1_000_000 + START_GRACE_MS - 1, none, () => false).phase, "running");
  assert.equal(runPhase(starting, 1_000_000 + START_GRACE_MS, none, () => false).phase, "lost");
  // Mint refused the whole request: its words.
  const refused = JSON.stringify({ schemaVersion: 2, capability: "surface.v1", ok: false, error: "Scan again first." });
  assert.deepEqual(
    runPhase(
      going,
      1_008_000,
      () => refused,
      () => true,
    ),
    { phase: "refused", message: "Scan again first." },
  );
  // Half an answer is not one.
  assert.equal(savedSurfaceAnswer(answer({ cleanedCount: 1 }).slice(0, 40)).status, "pending");
  // What is kept is read back only when whole.
  assert.deepEqual(parseDiskRun(JSON.parse(JSON.stringify(going))), going);
  assert.equal(parseDiskRun({ ...going, rows: [] }), undefined);
  assert.equal(parseDiskRun("nonsense"), undefined);
});

test("Optimizable's scan shows in every other pane, and the page's old 0 B is not its answer", () => {
  const strip = lookStripSVG({
    appearance: "dark",
    title: "Scanning Optimizable",
    estimate: 0.34,
    files: 144_384,
    color: GREEN,
  });
  assert.match(strip.svg, /Scanning Optimizable · 34%/);
  assert.match(strip.svg, /144,384 checked/);
  assert.ok(lit(strip.svg, GREEN) > 2, "its bar is lit to its share");
  // The page drew 0 B on 11-20; Mint looked at copies on 11-22 and again on 11-23 (clone-dedupe-scan.json).
  const page = Date.parse("2026-11-20T20:43:19Z");
  const copies = Date.parse("2026-11-23T08:26:43Z");
  assert.equal(pageOptimizable(0, page, copies), undefined);
  assert.equal(pageOptimizable(0, copies + 60_000, copies), 0, "a page drawn after the look still says it");
  assert.equal(pageOptimizable(0, page, undefined), 0);
  // A look that finds nothing says so.
  const empty = {
    key: "optimizable",
    title: "Optimizable",
    color: GREEN,
    bytes: 0,
    entries: [],
    bothHalves: true,
  } as unknown as Bucket;
  assert.match(drawn(bucketPicture(empty, [empty], "dark")), /Nothing to optimize right now/);
});

test("the header shows the newest look: never the Disk page of 11-20 while Mint's newer Scan is on its way", () => {
  const page = Date.parse("2026-11-20T20:43:19Z");
  const menuBar = Date.parse("2026-11-22T21:15:25Z");
  const pruned = Date.parse("2026-11-23T08:26:48Z");
  // 2:09: `disk.saved` asked, nothing kept (the clean forgot it): wait for Mint's rows, no 74.5 GB from 11-20.
  assert.equal(diskSource({ savedPending: true, page, menuBar }), "waiting");
  // Then Mint's rows, which a clean saved again at 00:26:48: their Scan ran at 21:15Z the day before.
  assert.equal(scanTimeOf(pruned, menuBar), menuBar);
  assert.equal(diskSource({ saved: scanTimeOf(pruned, menuBar), savedPending: false, page, menuBar }), "saved");
  // A Scan saved without a menu bar time, or a menu bar newer than the save (a Scan that found nothing): the save.
  assert.equal(scanTimeOf(pruned, undefined), pruned);
  assert.equal(scanTimeOf(menuBar, pruned + 3_600_000), menuBar);
  // A page drawn after Mint's last Scan is current: shown while Mint's rows come.
  assert.equal(diskSource({ savedPending: true, page: menuBar + 60_000, menuBar }), "page");
  // Raycast's kept answer when it is the newer look; Mint's rows when the two are one look.
  assert.equal(diskSource({ kept: menuBar + 3_600_000, savedPending: true, page, menuBar }), "kept");
  assert.equal(diskSource({ kept: menuBar + 30_000, saved: menuBar, savedPending: false, page, menuBar }), "saved");
  // An older Mint without saved rows: the page, at its own age.
  assert.equal(diskSource({ savedPending: false, page, menuBar }), "page");
  assert.equal(diskSource({ savedPending: false }), "none");
});

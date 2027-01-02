import { Cache, environment } from "@raycast/api";
import { readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseDiskRun, parseLookRun } from "./disk-run";
import type { DiskClean, DiskRun, LookKind, LookRun, RunPhase } from "./disk-run";
import type { Recent } from "./recent-answer";
import type { PendingQuit } from "./memory-receipt";
import { surfaceErrorFile } from "./mint-cli";
import { keptAfterRun, keptForStamp, keptSince } from "./free-disk-list";
import type { FreeDiskAnswer, KeptAnswer, KeptSaved } from "./free-disk-list";

// A Scan's rows or Optimizable's files run to about a megabyte; room for a few.
const cache = new Cache({ namespace: "mint-recent", capacity: 20 * 1024 * 1024 });

/** Free Disk's and Optimize Storage's last answers: what each shows at once when it opens again. */
export const FREE_DISK_ANSWER = "free-disk";
export const OPTIMIZE_ANSWER = "optimize-storage";

/** The answer a command kept under `key`, when there is a whole one. */
export function readRecent<T>(key: string): Recent<T> | undefined {
  try {
    const value = JSON.parse(cache.get(key) ?? "null") as Recent<T> | null;
    return value && Number.isFinite(value.at) && value.data ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The most one kept answer takes in Raycast's cache (round 11, VM walk 5 F2): 6 MiB, so the three that can be large
 * (Free Disk's kept answer, Optimizable's look kept alone, Mint's last Scan) fit in the cache's 20 MiB together, and
 * reading one back costs the opening a bounded heap. The walk's look at 1,865 files kept 0.6 MB; one at ten times
 * that, 5.9 MB. Each key holds one answer, replaced by the next.
 */
export const KEPT_BYTES_MOST = 6 * 1024 * 1024;

/** One answer's text, or nothing past `KEPT_BYTES_MOST`. */
function keptText(value: unknown): string | undefined {
  const text = JSON.stringify(value);
  return Buffer.byteLength(text) <= KEPT_BYTES_MOST ? text : undefined;
}

/**
 * Keeps `recent` under `key` in place of what was there. An answer past `KEPT_BYTES_MOST` is not kept, and the older
 * one goes too, so the next opening never lists it as the latest: it looks again. Says whether it was kept.
 */
export function keepRecent<T>(key: string, recent: Recent<T>): boolean {
  const text = keptText(recent);
  if (text === undefined) {
    cache.remove(key);
    return false;
  }
  cache.set(key, text);
  return true;
}

/** Forgets what `key` holds. */
export function forgetRecent(key: string): void {
  cache.remove(key);
}

/** What the last Optimize from Raycast left of its look (`optimizableFigure`). */
const OPTIMIZABLE_LEFT = "optimizable-left";

/** Notes what is left to optimize (`optimizeCopies`, the one place every Raycast Optimize runs); nothing left, no note. */
export function noteOptimizableLeft(bytes: number, at = Date.now()): void {
  if (bytes > 0) keepRecent(OPTIMIZABLE_LEFT, { at, data: { bytes } });
  else forgetOptimizableLeft();
}

export function forgetOptimizableLeft(): void {
  cache.remove(OPTIMIZABLE_LEFT);
}

export function optimizableLeft(now = Date.now()): { bytes: number; at: number } | undefined {
  const left = readRecent<{ bytes: number }>(OPTIMIZABLE_LEFT);
  if (!left || !Number.isFinite(left.data.bytes) || left.data.bytes <= 0) return undefined;
  // A note from a clock that was ahead would stand before every later one.
  return left.at <= now + 60_000 ? { at: left.at, bytes: left.data.bytes } : undefined;
}

/** When a Scan Raycast asked for last finished (round 15): every command's "Last Scan" counts it (`lastScanAt`). */
const RAYCAST_SCAN_AT = "raycast-scan-at";

/** Notes that a Scan Raycast asked for finished at `at` (`lookRequest`, the one place every Raycast Scan answers). */
export function noteScanFinished(at: number): void {
  if (Number.isFinite(at) && at > (raycastScanAt() ?? 0)) cache.set(RAYCAST_SCAN_AT, String(at));
}

/** When the last Scan Raycast asked for finished, if one did. */
export function raycastScanAt(): number | undefined {
  const at = Number(cache.get(RAYCAST_SCAN_AT));
  return Number.isFinite(at) && at > 0 ? at : undefined;
}

/** Free Memory's quit until its answer is shown (VM walk 8 12-19 L2): the next opening tells it when Esc came first. */
const MEMORY_QUIT_KEY = "memory-quit";

export function keepMemoryQuit(pending: PendingQuit): void {
  cache.set(MEMORY_QUIT_KEY, JSON.stringify(pending));
}

export function readMemoryQuit(): PendingQuit | undefined {
  try {
    const value = JSON.parse(cache.get(MEMORY_QUIT_KEY) ?? "null") as PendingQuit | null;
    return value && Number.isFinite(value.at) && Array.isArray(value.apps) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function forgetMemoryQuit(): void {
  cache.remove(MEMORY_QUIT_KEY);
}

/** Folders organized from Raycast, each with when (VM walk 8 12-19 L3): the menu bar's older count of one is not used. */
const ORGANIZED_KEY = "organized-folders";

/** Notes that Raycast organized `path` at `at`. */
export function noteOrganized(path: string, at = Date.now()): void {
  cache.set(ORGANIZED_KEY, JSON.stringify({ ...organizedFolders(), [path]: at }));
}

/** When Raycast last organized each folder it organized. */
export function organizedFolders(): Record<string, number> {
  try {
    const value = JSON.parse(cache.get(ORGANIZED_KEY) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(value).filter((entry): entry is [string, number] => Number.isFinite(entry[1])),
    );
  } catch {
    return {};
  }
}

/** Free Disk's kept answer under both of its keys (one per Mint generation of Optimizable), and the retired command's. */
const FREE_DISK_KEYS = [1, 2].map((halves) => `${FREE_DISK_ANSWER}:${halves}`);
const forgetRetiredAnswers = () => {
  for (const halves of [1, 2]) cache.remove(`${OPTIMIZE_ANSWER}:${halves}`);
};

/**
 * An Optimize spends the copies Free Disk kept: they go, and the Disk Scan stays (an Optimize removes no file). Before
 * 2026-12-03 any run forgot the whole answer, and with no Scan of Mint's own the next opening had nothing to list.
 */
export function dropKeptCopies(): void {
  forgetRetiredAnswers();
  for (const key of FREE_DISK_KEYS) {
    const kept = readRecent<FreeDiskAnswer>(key) as KeptAnswer | undefined;
    if (kept?.data.copies) keepRecent(key, { ...kept, data: { disk: kept.data.disk } });
  }
}

/**
 * AI Conversations' last answer (2026-12-22), in room of its own, so it never pushes out a kept Scan. Titles and paths
 * only, on this Mac only, as Free Disk's kept rows are.
 */
const conversations = new Cache({ namespace: "mint-conversations", capacity: 8 * 1024 * 1024 });
const CONVERSATIONS_KEY = "last";

export function keepConversations(answer: unknown): void {
  const text = keptText(answer);
  if (text === undefined) conversations.remove(CONVERSATIONS_KEY);
  else conversations.set(CONVERSATIONS_KEY, text);
}

export function readConversations(): unknown {
  try {
    return JSON.parse(conversations.get(CONVERSATIONS_KEY) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

// Free Disk's clean while it runs and until its answer is shown (2026-11-23, DZG-912): any opening of Free Disk or
// Mac Status reads it, so leaving the view never loses a clean or offers its rows a second time.
const RUN_KEY = "free-disk-run";
const RUN_ENDED_KEY = "free-disk-run-ended";

/** Where a clean's process writes Mint's answer: the extension's own folder, never Mint's. */
export function runAnswerFile(token: string): string {
  return join(environment.supportPath, "runs", `answer-${token}.json`);
}

export function readDiskRun(): DiskRun | undefined {
  try {
    return parseDiskRun(JSON.parse(cache.get(RUN_KEY) ?? "null"));
  } catch {
    return undefined;
  }
}

export function keepDiskRun(run: DiskRun): void {
  cache.set(RUN_KEY, JSON.stringify(run));
}

/** The run's answer has been shown: forget it and its file, and say when it ended (Mac Status reads that). */
export function forgetDiskRun(run: DiskRun, endedAt = Date.now()): void {
  if (readDiskRun()?.token === run.token) cache.remove(RUN_KEY);
  rmSync(run.answerFile, { force: true });
  rmSync(surfaceErrorFile(run.answerFile), { force: true });
  cache.set(RUN_ENDED_KEY, String(endedAt));
}

/**
 * A clean is over (`phase`): Free Disk's kept answer loses what it removed (`keptAfterRun`), then the run is forgotten,
 * at the same time (VM walk 3 12-03 W3-DA). The answer stays as one entry per key and only shrinks.
 */
export function settleDiskRun(run: DiskRun, phase: RunPhase<DiskClean>, endedAt = Date.now()): void {
  forgetRetiredAnswers();
  for (const key of FREE_DISK_KEYS) {
    const next = keptAfterRun(keptSince(readRecent<FreeDiskAnswer>(key), lastRunEnded()), run, phase, endedAt);
    if (next) keepRecent(key, next);
    else cache.remove(key);
  }
  forgetDiskRun(run, endedAt);
}

/** When Free Disk's last clean ended: figures from before it no longer say what is on the disk. */
export function lastRunEnded(): number | undefined {
  const at = Number(cache.get(RUN_ENDED_KEY));
  return Number.isFinite(at) && at > 0 ? at : undefined;
}

/** A file's text, or nothing when it is not there (yet). */
export function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

/** When a file was last written, or nothing when it is not there. */
export function writtenAt(file: string): number | undefined {
  try {
    return statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

// Free Disk's looks while they run and until a view has shown their answer (2026-11-23, DZG-912).
const lookKey = (kind: LookKind) => `free-disk-look:${kind}`;

/** Where a look's process writes Mint's answer. */
export function lookAnswerFile(token: string): string {
  return join(environment.supportPath, "runs", `look-${token}.json`);
}

export function readLookRun(kind: LookKind): LookRun | undefined {
  try {
    return parseLookRun(JSON.parse(cache.get(lookKey(kind)) ?? "null"));
  } catch {
    return undefined;
  }
}

export function keepLookRun(run: LookRun): void {
  cache.set(lookKey(run.kind), JSON.stringify(run));
}

/** A view has shown the look's answer (or it is lost): forget it and its file. */
export function forgetLookRun(kind: LookKind, token: string): void {
  const run = readLookRun(kind);
  if (run?.token !== token) return;
  cache.remove(lookKey(kind));
  rmSync(run.answerFile, { force: true });
  rmSync(surfaceErrorFile(run.answerFile), { force: true });
}

// Mint's last Scan as `disk.saved` last listed it (2026-11-23, DZG-912): Mint takes 2 to 7 s to answer (its signature
// check of Mint.app alone took 0.9 to 5.8 s that morning), so Free Disk lists what it kept at once, while
// `last-scan.json` is the file that answer came from.
const SAVED_KEY = "free-disk-saved";

/** The kept answer, only when it came from the `last-scan.json` that is there now (`stamp`). */
export function readKeptSaved<T>(stamp: string | undefined): T | undefined {
  try {
    return keptForStamp(JSON.parse(cache.get(SAVED_KEY) ?? "null") as KeptSaved<T> | null, stamp);
  } catch {
    return undefined;
  }
}

/**
 * The answer kept last, whatever `last-scan.json` is now: what stands in for Mint's last Scan when asking for it failed
 * (Mac Status, round 15, VM walk 6 F4). Never acted on.
 */
export function readLastSaved<T>(): T | undefined {
  try {
    return (JSON.parse(cache.get(SAVED_KEY) ?? "null") as KeptSaved<T> | null)?.data ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Mint answers "none" for a Scan past its day: that never takes the place of what the same Scan listed (VM walk 9: 21.7
 * GB on the first opening, 10.7 on the next). For another `last-scan.json` it says there is nothing to list.
 */
export function keepSaved<T>(stamp: string | undefined, data: T): void {
  if (!stamp) return;
  if ((data as { available?: boolean } | undefined)?.available === false) {
    if (readKeptSaved(stamp) === undefined) cache.remove(SAVED_KEY);
    return;
  }
  // Past `KEPT_BYTES_MOST` the older one goes too: it came from another `last-scan.json`.
  const text = keptText({ stamp, data });
  if (text === undefined) cache.remove(SAVED_KEY);
  else cache.set(SAVED_KEY, text);
}

// Free Disk's steps without React (round 13, 2026-12-04): a look followed or started, an Optimize of chosen copies, a
// clean of chosen rows, each as Free Disk runs it. Get Back Space, which has no view, calls the same look and Optimize
// (never the clean, 2026-12-30), so a run from either leaves the same records behind: the kept answer less what went,
// the clean the next opening follows, and the durations each bar forecasts from.

import { plural, processRuns, runMintSurface, runMintSurfaceToFile } from "./mint-cli";
import type { MintSurfaceRequest, MintSurfaceResponse } from "./mint-cli";
import { baseName, presented } from "./mint-panes";
import type { OptimizePresent, OptimizeScan } from "./mint-panes";
import { ACTIONABLE_MS } from "./recent-answer";
import {
  dropKeptCopies,
  forgetLookRun,
  forgetOptimizableLeft,
  forgetRecent,
  keepDiskRun,
  keepLookRun,
  lookAnswerFile,
  noteOptimizableLeft,
  noteScanFinished,
  readDiskRun,
  readLookRun,
  readText,
  settleDiskRun,
  writtenAt,
} from "./recent-store";
import { RUN_TIMEOUT_MS, cleanOutcome, followRun, followsLook, isRunning, runPhase, runningRows } from "./disk-run";
import type { DiskClean, DiskRun, LookKind, LookRun, RunOutcome, RunPhase } from "./disk-run";
import { devHeap, fileBytes } from "./dev-heap";
import { rememberDuration } from "./use-wait";
import { keptSizes } from "./mint-plan";
import { planHeld } from "./plan-gate";

/** The signature check before a request (`verifyBeforeRequest`); the tests' stand-in CLIs are unsigned scripts. */
export type Verify = (path: string, action: string) => Promise<boolean>;
type Request = Omit<MintSurfaceRequest, "schemaVersion">;

/** Each request's recent durations, by these keys (`use-wait.ts`): its bar's forecast. */
export const SCAN_KEY = "disk.scan";
export const OPTIMIZE_KEY = "optimize.scan";
/** Seconds per hundred rows recent cleans took, for a clean's bar (`expectedCleanSeconds`). */
export const CLEAN_PACE_KEY = "disk.clean.per-hundred";
export const OPTIMIZE_RUN_KEY = "disk.optimize";

export type OptimizeResult = {
  reclaimedBytes: number;
  compressedFiles?: number;
  cancelled: boolean;
  failures?: Array<{ name: string; reason: string }>;
};

/**
 * A look an earlier opening started: followed while it runs, or shown once it has answered within the time Mint
 * holds its rows. Anything else is let go.
 */
export function liveLook(kind: LookKind): LookRun | undefined {
  const kept = readLookRun(kind);
  if (!kept) return undefined;
  const now = Date.now();
  const phase = runPhase<object>(kept, now, readText, processRuns).phase;
  if (followsLook(phase, writtenAt(kept.answerFile), now, ACTIONABLE_MS)) return kept;
  forgetLookRun(kind, kept.token);
  return undefined;
}

/**
 * One look: followed when an earlier opening started it under this token, else started. Its process writes Mint's
 * answer to a file of its own, so it goes on when the view closes and the next opening picks it up where it is
 * (2026-11-23; before, a look ended with its view, 11-10).
 */
/** A Disk Scan that finished (not one stopped): when it did is every command's "Last Scan" (`lastScanAt`). */
function noteIfScan(kind: LookKind, answer: object, file: string) {
  const ended = answer as { cancelled?: boolean; complete?: boolean };
  if (kind === "disk" && !ended.cancelled && ended.complete !== false) noteScanFinished(writtenAt(file) ?? Date.now());
}

export async function lookRequest<T extends object>(
  kind: LookKind,
  cli: string,
  token: string,
  request: Request,
  durationKey: string,
  verify?: Verify,
): Promise<T & MintSurfaceResponse> {
  const kept = readLookRun(kind);
  if (kept?.token === token) {
    const phase = await followRun<T>(kept, readText, processRuns);
    if (phase.phase === "ended") {
      devHeap("look-answer", { kind, followed: true, bytes: () => fileBytes(kept.answerFile) });
      noteIfScan(kind, phase.answer, kept.answerFile);
      return phase.answer;
    }
    forgetLookRun(kind, token);
    if (phase.phase === "refused") throw new Error(phase.message);
    // Draft words for Yukun.
    throw new Error("This Scan stopped before it finished. Press ⌘R to scan again.");
  }
  const record: LookRun = { kind, token, startedAt: Date.now(), answerFile: lookAnswerFile(token) };
  keepLookRun(record);
  devHeap("look-start", { kind });
  try {
    const result = await runMintSurfaceToFile<T>(
      cli,
      request,
      record.answerFile,
      30 * 60_000,
      (pid) => keepLookRun({ ...record, pid }),
      verify,
    );
    devHeap("look-answer", { kind, bytes: () => fileBytes(record.answerFile) });
    rememberDuration(durationKey, (Date.now() - record.startedAt) / 1000);
    noteIfScan(kind, result, record.answerFile);
    return result;
  } catch (error) {
    forgetLookRun(kind, token);
    throw error;
  }
}

/** The clean an earlier opening or command started, while its process still runs. */
export function runningClean(now = Date.now()): DiskRun | undefined {
  const going = readDiskRun();
  return going && runPhase(going, now, readText, processRuns).phase === "running" ? going : undefined;
}

/** Whether a clean that still runs is removing any of these rows (2026-11-23: the same 104 rows, deleted twice). */
export function alreadyGoing(entries: Array<{ id: string; path: string }>): boolean {
  const going = runningClean();
  return Boolean(going && entries.some((entry) => isRunning(entry, runningRows(going))));
}

/**
 * A clean is over: the kept answer loses what went (`settleDiskRun`). Once only: an opening that followed the run,
 * or the one that sent it, may have settled it first, and the run's file is gone then, which reads as a lost
 * answer and would forget the kept answer the first settle had just pruned.
 */
export function settleOnce(run: DiskRun, phase: () => RunPhase<DiskClean>): void {
  if (readDiskRun()?.token !== run.token) return;
  settleDiskRun(run, phase());
}

/**
 * One clean of chosen rows, `record` kept first (`keepDiskRun`): Mint's answer goes to the run's own file, so an
 * opening after the sender has gone follows it; the pace is remembered for the next bar; once it is over the kept
 * answer loses what went. `answered` runs with Mint's answer, `settling` just before the settle.
 */
export async function sendClean(
  cli: string,
  record: DiskRun,
  request: Request,
  options: {
    verify?: Verify;
    answered?: (result: DiskClean, outcome: RunOutcome) => void;
    settling?: () => void;
  } = {},
): Promise<RunOutcome> {
  // What Mint answered: the kept answer loses what went, once the clean is over (`settleDiskRun`).
  let phase: RunPhase | undefined;
  try {
    const result = await runMintSurfaceToFile<DiskClean>(
      cli,
      request,
      record.answerFile,
      RUN_TIMEOUT_MS,
      (pid) => keepDiskRun({ ...record, pid }),
      options.verify,
    );
    phase = { phase: "ended", answer: result };
    const seconds = (Date.now() - record.startedAt) / 1000;
    rememberDuration(CLEAN_PACE_KEY, Math.max(1, ((seconds - 15) * 100) / record.rows.length));
    const outcome = cleanOutcome(record.rows, result, record.permanent);
    options.answered?.(result, outcome);
    return outcome;
  } finally {
    options.settling?.();
    // No answer: Mint's refusal in the run's file, or a request that never started (nothing went).
    settleOnce(record, () => phase ?? runPhase(record, Date.now(), readText, processRuns));
  }
}

/**
 * One Optimize of chosen copies: the copies kept for the next opening are spent, the look kept alone too (its Disk
 * Scan stays, since an Optimize removes no file); then what came back, and what the week held. `run` and `held` are
 * Mint's requests (a test gives its own).
 */
export async function optimizeCopies(
  input: {
    cli: string;
    copies: OptimizeScan;
    /** Which of `copies` Mint's page offers; all of them when Mint did not say. */
    present?: OptimizePresent;
    itemIDs: string[];
    progressToken: string;
    copiesKey: string;
  },
  deps: {
    verify?: Verify;
    run?: (cli: string, request: Request) => Promise<OptimizeResult>;
    held?: (cli: string, keptBytes: number[]) => Promise<boolean>;
  } = {},
): Promise<RunOutcome> {
  const { cli, copies, itemIDs, progressToken, copiesKey } = input;
  const run =
    deps.run ??
    ((path: string, request: Request) =>
      runMintSurface<OptimizeResult>(path, request, 30 * 60_000, undefined, deps.verify));
  const held = deps.held ?? ((path: string, keptBytes: number[]) => planHeld(path, keptBytes, deps.verify));
  const started = Date.now();
  const leftAfter = (done: ReadonlySet<string>) =>
    presented(copies, input.present)
      .filter((copy) => !done.has(copy.id))
      .reduce((sum, copy) => sum + Math.max(0, copy.estimatedSavingBytes), 0);
  dropKeptCopies();
  forgetRecent(copiesKey);
  // Also what stands when Mint refuses the run (the free week used up): nothing went.
  noteOptimizableLeft(leftAfter(new Set()));
  const result = await run(cli, {
    action: "disk.optimize",
    sessionID: copies.sessionID,
    itemIDs,
    confirmed: true,
    progressToken,
  });
  rememberDuration(OPTIMIZE_RUN_KEY, (Date.now() - started) / 1000);
  const failures = result.failures ?? [];
  const refused = new Set(failures.map((failure) => failure.name));
  const chosen = new Set(itemIDs);
  const done = result.cancelled
    ? []
    : copies.items
        .filter((copy) => chosen.has(copy.id))
        .filter((copy) => !refused.has(copy.path) && !refused.has(baseName(copy.path)))
        .map((copy) => copy.id);
  // Stopped part way, Mint does not say which files went: the pages look again.
  if (result.cancelled) forgetOptimizableLeft();
  else noteOptimizableLeft(leftAfter(new Set(done)));
  const leftSizes = keptSizes(
    failures,
    copies.items.filter((copy) => chosen.has(copy.id)),
    (copy) => [copy.path],
    (copy) => copy.estimatedSavingBytes,
  );
  // Files left as they were, one larger than what is left of the week: the week held them.
  const weekHeld = failures.length > 0 && (await held(cli, leftSizes));
  const leftBytes = leftSizes.reduce((sum, size) => sum + size, 0);
  return {
    done,
    receipt: { bytes: result.reclaimedBytes, text: "back · nothing deleted" },
    problem: failures.length
      ? `${plural(failures.length, "file")} left as ${failures.length === 1 ? "it was" : "they were"}: ${failures[0].reason}`
      : undefined,
    held: weekHeld,
    ...(weekHeld && leftBytes > 0 ? { heldBytes: leftBytes } : {}),
    // The copies session is spent by any Optimize: Optimizable looks again (`needsLook`).
    fresh: false,
  };
}

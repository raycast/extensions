// A Free Disk run that outlives the view it started in. Pure but for the file and process reads it is handed, so the
// tests call what the commands decide.
//
// Yukun, 2026-11-23 (recording 00:25): she confirmed a 104-row delete in Safe to clean, saw "Deleting · 0 of 104"
// for six seconds, opened Mac Status and came back. Free Disk had forgotten the run and listed the same rows from
// Mint's last Scan (Mint prunes it only when a clean ends), so she deleted them again: Mint ran both cleans side by
// side (io-reports run-DF695B20, 59 s, and run-AFBB8C42, 44 s, both ending 00:26:47) and the second refused 5,286
// files as already gone. Both cleans worked; neither answer reached a view.

import { plural, savedSurfaceAnswer } from "./mint-cli";
import type { MintSurfaceResponse } from "./mint-cli";
import { finishedRows } from "./mint-panes";
import type { BucketKey } from "./mint-panes";

/** What `disk.clean` answers (Mint 1.0.81 and later). */
export type DiskClean = {
  cleanedCount: number;
  failedCount: number;
  physicallyReclaimedBytes?: number;
  movedToTrashBytes: number;
  permanentlyDeletedBytes: number;
  blockedCount: number;
  /** What the week's free allowance held back. */
  blockedBytes?: number;
  failures?: Array<{ path: string; reason: string }>;
  /** Mint 1.0.81: the scan's other rows, reviewable again without a second scan. */
  nextSessionID?: string | null;
};

export type DiskRunRow = { id: string; path: string; bytes: number };

/** One clean as Free Disk keeps it until its answer has been shown. */
export type DiskRun = {
  /** The request's progress token: Mint names the rows it finishes in `progress-<token>.json`. */
  token: string;
  key: BucketKey;
  verb: string;
  rows: DiskRunRow[];
  permanent: boolean;
  startedAt: number;
  /** Where the request's process writes Mint's answer (`runMintSurfaceToFile`). */
  answerFile: string;
  /** The request's process, once it has started. */
  pid?: number;
  /**
   * The session the clean was sent with: the kept answer that holds it is spent by it, and takes Mint's next one
   * (`keptAfterRun`). Absent in a run kept before 2026-12-03.
   */
  sessionID?: string;
};

/** The longest a clean may take (`disk.clean`'s timeout), with a minute for Mint to write its answer. */
export const RUN_TIMEOUT_MS = 30 * 60_000;
/** A run is written down before Mint's signature check; one whose process never started is let go after this. */
export const START_GRACE_MS = 60_000;

export type RunPhase<T extends object = DiskClean> =
  | { phase: "running" }
  | { phase: "ended"; answer: T & MintSurfaceResponse }
  | { phase: "refused"; message: string }
  | { phase: "lost" };

/** What `runPhase` reads of a run: where its answer goes, when it started, its process. */
export type RunFile = { answerFile: string; startedAt: number; pid?: number };

/** A kept run, or nothing when what is kept is not one (an older shape, a broken write). */
export function parseDiskRun(value: unknown): DiskRun | undefined {
  const run = value as Partial<DiskRun> | null | undefined;
  if (!run || typeof run !== "object") return undefined;
  // Keep: a person's move of Keep rows to the Trash (Mint 1.2.8).
  const keys: BucketKey[] = ["optimizable", "safeToClean", "yours", "look", "keep"];
  const rows = Array.isArray(run.rows)
    ? run.rows.filter(
        (row): row is DiskRunRow =>
          Boolean(row) && typeof row.id === "string" && typeof row.path === "string" && Number.isFinite(row.bytes),
      )
    : [];
  if (
    typeof run.token !== "string" ||
    !keys.includes(run.key as BucketKey) ||
    typeof run.verb !== "string" ||
    typeof run.answerFile !== "string" ||
    !Number.isFinite(run.startedAt) ||
    rows.length === 0
  ) {
    return undefined;
  }
  return {
    token: run.token,
    key: run.key as BucketKey,
    verb: run.verb,
    rows,
    permanent: run.permanent === true,
    startedAt: run.startedAt as number,
    answerFile: run.answerFile,
    ...(Number.isSafeInteger(run.pid) && (run.pid as number) > 1 ? { pid: run.pid } : {}),
    ...(typeof run.sessionID === "string" && run.sessionID ? { sessionID: run.sessionID } : {}),
  };
}

/**
 * Where a kept run is: Mint's answer is in its file (ended, or refused with Mint's words), its process still runs
 * (running), or neither (lost: the process ended without an answer, or never started). `read` gives the answer
 * file's text, `runs` whether a process still runs.
 */
export function runPhase<T extends object = DiskClean>(
  run: RunFile,
  now: number,
  read: (file: string) => string | undefined,
  runs: (pid: number) => boolean,
): RunPhase<T> {
  const answerNow = () => {
    const saved = savedSurfaceAnswer<T>(read(run.answerFile));
    if (saved.status === "answered") return { phase: "ended", answer: saved.response } as const;
    if (saved.status === "refused") return { phase: "refused", message: saved.message } as const;
    return undefined;
  };
  const first = answerNow();
  if (first) return first;
  const age = now - run.startedAt;
  if (age < 0) return { phase: "lost" };
  if (run.pid === undefined) return age < START_GRACE_MS ? { phase: "running" } : { phase: "lost" };
  if (age < RUN_TIMEOUT_MS + START_GRACE_MS && runs(run.pid)) return { phase: "running" };
  // The process ended between the two reads: its answer is there now.
  return answerNow() ?? { phase: "lost" };
}

export type RunOutcome = {
  /** The rows Mint removed, to strike. */
  done: string[];
  receipt: { bytes: number; text: string };
  problem?: string;
  /** Rows the week's free allowance held back. */
  held: boolean;
  /** What it held, for the plan page; none when Mint does not say. */
  heldBytes?: number;
  /**
   * A chosen row is still listed (held back, refused, or not named): Mint's next session holds only the rows the clean
   * did not name, so ↵ on that row needs a fresh answer, not the next session (review 12-03 C-F9).
   */
  fresh: boolean;
};

/**
 * What a clean gave back, from Mint's answer: the rows it removed, the receipt and what it kept. Rows Mint held back
 * for the free allowance are not named in its answer, so none is struck from it then; Mint names each row it removes
 * while it runs (`useStrike` reads them), and Mint's last Scan asked again lists what is left (`fresh`).
 */
export function cleanOutcome(rows: DiskRunRow[], result: DiskClean, permanent: boolean): RunOutcome {
  const done = result.blockedCount ? [] : finishedRows(rows, result.failedCount ?? 0, result.failures);
  const held = result.blockedCount > 0;
  const problems = [
    result.blockedCount
      ? `${plural(result.blockedCount, "item")} held back by Mint's available free allowance`
      : undefined,
    result.failedCount ? `${result.failedCount} kept: ${result.failures?.[0]?.reason ?? "macOS refused"}` : undefined,
  ].filter(Boolean);
  return {
    done,
    receipt: permanent
      ? { bytes: result.physicallyReclaimedBytes ?? result.permanentlyDeletedBytes, text: "freed" }
      : { bytes: result.movedToTrashBytes, text: "moved to the Trash" },
    problem: problems.length ? problems.join(" · ") : undefined,
    held,
    ...(held && Number.isFinite(result.blockedBytes) && (result.blockedBytes as number) > 0
      ? { heldBytes: result.blockedBytes }
      : {}),
    fresh: done.length < rows.length,
  };
}

/**
 * One ↵ at a time: taken before a run's first wait, let go when it settles. A view's own state is its render's, so a
 * second ↵ before the next render passed a check of it (review 12-03 C-F19).
 */
export function runLatch(): { enter: () => boolean; leave: () => void } {
  let held = false;
  return {
    enter: () => {
      if (held) return false;
      held = true;
      return true;
    },
    leave: () => {
      held = false;
    },
  };
}

/** The rows a run is removing, by id and by path: a row from a new look at the same Scan has the same of both. */
export function runningRows(run: DiskRun | undefined): { ids: ReadonlySet<string>; paths: ReadonlySet<string> } {
  return { ids: new Set(run?.rows.map((row) => row.id) ?? []), paths: new Set(run?.rows.map((row) => row.path) ?? []) };
}

/** Whether a listed row is one a running clean is removing: never offered again until it ends. */
export function isRunning(entry: { id: string; path: string }, running: ReturnType<typeof runningRows>): boolean {
  return running.ids.has(entry.id) || running.paths.has(entry.path);
}

/** Seconds a clean of `rows` rows is expected to take, from the seconds per hundred rows recent cleans took. */
export function expectedCleanSeconds(rows: number, perHundred: number): number {
  const count = Number.isFinite(rows) && rows > 0 ? rows : 1;
  // Mint asks every row again before the first goes (16 s for 104 rows on 2026-11-23), whatever the count.
  return 15 + (Math.max(1, perHundred) * count) / 100;
}

/**
 * A look Free Disk started, while it runs and until a view has shown its answer (2026-11-23 08:32: Safe to clean was
 * at 14% when Yukun opened Mac Status; back in Free Disk, ↵ started it again from 0%). The look goes on without the
 * view, writing Mint's answer to its file, and the next opening follows it instead of starting another.
 */
export type LookKind = "disk" | "copies";
export type LookRun = { kind: LookKind; token: string; startedAt: number; answerFile: string; pid?: number };

/** A kept look, or nothing when what is kept is not one. */
export function parseLookRun(value: unknown): LookRun | undefined {
  const run = value as Partial<LookRun> | null | undefined;
  if (!run || typeof run !== "object") return undefined;
  if (
    (run.kind !== "disk" && run.kind !== "copies") ||
    typeof run.token !== "string" ||
    typeof run.answerFile !== "string" ||
    !Number.isFinite(run.startedAt)
  ) {
    return undefined;
  }
  return {
    kind: run.kind,
    token: run.token,
    startedAt: run.startedAt as number,
    answerFile: run.answerFile,
    ...(Number.isSafeInteger(run.pid) && (run.pid as number) > 1 ? { pid: run.pid } : {}),
  };
}

/**
 * Whether an opening follows a kept look: while it runs, or once it has answered within `fresh` (Mint holds a look's
 * rows 15 minutes; an older answer is in Mint's last Scan by then). `answeredAt` is when its answer was written.
 */
export function followsLook(
  phase: RunPhase<object>["phase"],
  answeredAt: number | undefined,
  now: number,
  fresh: number,
): boolean {
  if (phase === "running") return true;
  if (phase !== "ended") return false;
  return answeredAt !== undefined && now - answeredAt < fresh;
}

/** Waits for a kept run to end: its answer, Mint's refusal, or lost. */
export function followRun<T extends object>(
  run: RunFile,
  read: (file: string) => string | undefined,
  runs: (pid: number) => boolean,
  pollMs = 500,
  now: () => number = Date.now,
): Promise<RunPhase<T>> {
  return new Promise((resolve) => {
    const check = () => {
      const phase = runPhase<T>(run, now(), read, runs);
      if (phase.phase !== "running") {
        resolve(phase);
        return true;
      }
      return false;
    };
    if (check()) return;
    const timer = setInterval(() => {
      if (check()) clearInterval(timer);
    }, pollMs);
  });
}

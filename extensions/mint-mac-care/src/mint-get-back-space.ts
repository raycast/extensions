// Get Back Space (round 13; Yukun, 2026-12-04): one press, no view. It takes what Mint can make smaller with nothing
// deleted, and only that (Yukun, 2026-12-30: "只拿不删的", then "一起改" for this command; until then it also deleted
// Safe to clean's rows). Safe to clean is Free Disk's, which lists it and asks before it deletes: nothing here can send
// a clean. It takes Optimizable's rows as Free Disk ticks them at the start and runs them with Free Disk's own step
// (`free-disk-steps.ts`): the freshest answer Mint lets it act on, else a Scan first; a look at Optimizable when it was
// not looked at; then the Optimize. One toast says where it is and, at the end, what came back in Mint's own figures,
// or what stopped it and what to do next. Free Disk, Mac Status, History and Mint Insights read what it leaves.

import { LaunchType, Toast, environment, launchCommand, showToast } from "@raycast/api";
import { closeSync, mkdirSync, openSync, rmSync, utimesSync } from "node:fs";
import { dirname, join } from "node:path";
import { keepLookAfter, keepLookOf } from "./agents-optimize";
import type { AgentCopies } from "./agents-optimize";
import "./command-name";
import { BLOCKER_WORDS, onMintBlocked } from "./mint-blocker";
import type { MintAppBlocker } from "./mint-blocker";
import { openMint, ranOutOfTime, runMintSurface } from "./mint-cli";
import type { MintCLIResolution, MintCLIVersion } from "./mint-cli";
import { bucketsOf } from "./mint-panes";
import type { DiskScan, OptimizePresent, OptimizeScan } from "./mint-panes";
import { COULD_NOT_FINISH, STATUS_WORDS } from "./mint-model";
import { WORDS } from "./mint-plan";
import { NO_ANSWER_IN_TIME } from "./put-back-guard";
import { answerToKeep, canActOn, copiesToKeep, looksAgain, mintScannedSince } from "./recent-answer";
import { lastMintScan } from "./mint-saved";
import {
  FREE_DISK_ANSWER,
  dropKeptCopies,
  forgetLookRun,
  forgetRecent,
  keepRecent,
  lastRunEnded,
  lookAnswerFile,
  readRecent,
  writtenAt,
} from "./recent-store";
import { cleanPlan, copiesLookKey, freeDiskStatus, keptCopies, keptOnOpen, sectionsOf } from "./free-disk-list";
import type { CopiesLook, FreeDiskAnswer, KeptAnswer, Part } from "./free-disk-list";
import {
  OPTIMIZE_KEY,
  OPTIMIZE_RUN_KEY,
  SCAN_KEY,
  liveLook,
  lookRequest,
  optimizeCopies,
  runningClean,
} from "./free-disk-steps";
import type { Verify } from "./free-disk-steps";
import { planRefused } from "./plan-gate";
import { runFraction, scanEstimatedFraction } from "./progress-estimate";
import { newProgressToken, settledCount } from "./use-progress";
import { expectedDuration } from "./use-wait";
import { keepBlocker, mintCLIForRun } from "./use-mint-cli";

/** Free Disk's words while a run already goes (`mint-scan.tsx`). */
const ALREADY = "Already on its way back";
const READING = "Reading Mint's last Scan…";
/** Raycast's command that shows Mint's blocker pages (`MissingMint`): install, reinstall, update. */
const FREE_DISK = "mint-scan";
/** This command's entry point (`package.json`), as its requests name it and its kept Scan records it (`askedBy`). */
export const GET_BACK_SPACE = "mint-get-back-space";
/** Mint 1.2.x's update words for a command with no page (`mint-ai.ts`). */
const UPDATE_WORDS =
  "Mint needs an update for this. Open Mac Status in Raycast and press ↵: Raycast updates Mint, then ask again.";

/** One run at a time, across Raycast's processes: a file only the first press creates. */
const LATCH_FILE = () => join(environment.supportPath, "get-back-space.lock");
/** The run touches its latch this often; one untouched this long is left from a run that ended without letting go. */
const LATCH_BEAT_MS = 5_000;
const LATCH_STALE_MS = 30_000;

export type GetBackOptions = {
  /** Mint's CLI, as Raycast's commands find it (`mintCLIForRun`). */
  resolve?: () => Promise<MintCLIResolution>;
  /** The signature check before each request (the tests' stand-in CLIs are unsigned scripts). */
  verify?: Verify;
  /** How often the toast's words move. */
  beatMs?: number;
};

/** How a press that reached Mint's Optimize ended, for a page that shows it (Mint Insights): the toast is gone in 3 s. */
export type GetBackEnd = {
  at: number;
  /** What came back. */
  bytes: number;
  /** What is left of what this press was to take; none when Mint does not say. */
  left?: number;
  /** The week's free allowance stopped it. */
  held: boolean;
};

type Say = (fields: { title: string; message?: string; style?: Toast.Style }) => void;

export default async function Command() {
  await getBackSpace();
}

/**
 * One press of Get Back Space, start to end. Never throws: every way it ends is said in its toast. Answers how the
 * Optimize ended, or nothing when none was sent or it failed.
 */
export async function getBackSpace(options: GetBackOptions = {}): Promise<GetBackEnd | undefined> {
  const latch = takeLatch(Date.now());
  if (latch === "busy") {
    await showToast({ style: Toast.Style.Success, title: ALREADY });
    return;
  }
  const toast = await showToast({ style: Toast.Style.Animated, title: READING });
  const say: Say = ({ title, message, style }) => {
    toast.title = title;
    toast.message = message;
    if (style) toast.style = style;
  };
  if (latch === "failed") {
    say({ style: Toast.Style.Failure, title: COULD_NOT_FINISH, message: STATUS_WORDS.busy });
    await showEnding(toast);
    return;
  }
  // A request Mint refused for the app in Applications (`mint-blocker.ts`): kept for every command, shown on Free
  // Disk's page.
  let blocked: MintAppBlocker | undefined;
  const stopListening = onMintBlocked((blocker) => {
    blocked = blocker;
    keepBlocker(blocker);
  });
  let handedOver = false;
  try {
    // A clean Free Disk started still runs: nothing is sent beside it.
    if (runningClean()) {
      say({ style: Toast.Style.Success, title: ALREADY });
      return;
    }
    const resolution = await (options.resolve ?? mintCLIForRun)();
    if (resolution.status !== "ready") {
      handedOver = await showBlocker(resolution.status, toast, say);
      return;
    }
    return await run(resolution.path, resolution.version, say, toast, options);
  } catch (error) {
    if (blocked) {
      handedOver = await showBlocker(blocked, toast, say);
      return;
    }
    say(failureWords(error));
  } finally {
    stopListening();
    latch.release();
    if (!handedOver) await showEnding(toast);
  }
}

/** What a request that failed says: Mint's own words, or, when it ran out of time or mint-cli could not check Mint, I21. */
export function failureWords(error: unknown): { title: string; message?: string; style: Toast.Style } {
  const said = error instanceof Error ? error.message.trim() : String(error ?? "").trim();
  if (ranOutOfTime(error) || !said || said === STATUS_WORDS.busy)
    return { style: Toast.Style.Failure, title: NO_ANSWER_IN_TIME, message: STATUS_WORDS.busy };
  return { style: Toast.Style.Failure, title: COULD_NOT_FINISH, message: said };
}

/** Nothing in what this press takes. Never said of the disk as a whole: caches may be ready in Free Disk. */
const NOTHING_LEFT = "Nothing to optimize right now";

/**
 * No Mint to ask: Free Disk opens on its page for it (install, reinstall, update); its words when that cannot open.
 * True when this press's toast was put away for that page or for a toast of its own (nothing more to show in it).
 */
async function showBlocker(
  status: Exclude<MintCLIResolution["status"], "ready">,
  toast: Toast,
  say: Say,
): Promise<boolean> {
  if (status === "slow") {
    say({ style: Toast.Style.Failure, title: NO_ANSWER_IN_TIME, message: STATUS_WORDS.busy });
    return false;
  }
  try {
    await toast.hide();
    await launchCommand({ name: FREE_DISK, type: LaunchType.UserInitiated });
  } catch {
    await showToast({
      style: Toast.Style.Failure,
      title: COULD_NOT_FINISH,
      message: status === "incompatible" ? UPDATE_WORDS : BLOCKER_WORDS[status],
    });
  }
  return true;
}

/**
 * The ending, shown before the press returns (round 15, VM walk 6 F2 and F3). Raycast sends each change to a toast after
 * the last one was answered and does not wait for them (`@raycast/api` 2.13.1, `Toast.update`); a command with no view
 * ends when its function returns, so the ending's changes were still queued, and the toast went with the command,
 * still "Deleting · 0 of 21". `show()` sends the toast whole once every change before it went, and Raycast shows a
 * toast sent while its window is closed as a HUD ("`showToast()` will fallback to `showHUD()` if the Raycast window is
 * closed", Raycast's Toast docs), so the ending is seen with the window open or closed. `showHUD` itself would close
 * Raycast's window (`@raycast/api` types: "A HUD will automatically hide the main window"), and with it Free Disk and
 * the toast's "Open Mint".
 */
async function showEnding(toast: Toast): Promise<void> {
  try {
    await toast.show();
  } catch {
    // Raycast could not take it: nothing else can be shown.
  }
}

type Answer = {
  disk: DiskScan;
  /** Where the Disk rows came from: Free Disk's kept answer, Mint's last Scan, or a Scan of this press. */
  diskFrom: "kept" | "saved" | "scan";
  diskAt: number;
  copies?: OptimizeScan;
  present?: OptimizePresent;
  copiesFrom?: "kept" | "scan";
  copiesAt?: number;
  /** Why Optimizable has no copies: its look failed. */
  copiesError?: unknown;
  partitioned: boolean;
};

async function run(
  cli: string,
  version: MintCLIVersion,
  say: Say,
  toast: Toast,
  options: GetBackOptions,
): Promise<GetBackEnd | undefined> {
  const verify = options.verify;
  const grouped = version.capabilities?.includes("surface.groups.v1") ?? false;
  const bothHalves = version.capabilities?.includes("surface.optimizable.v1") ?? false;
  const savedRows = version.capabilities?.includes("surface.saved.v1") ?? false;
  const keptKey = `${FREE_DISK_ANSWER}:${bothHalves ? 2 : 1}`;
  const copiesKey = copiesLookKey(keptKey);
  const looks: string[] = [];
  try {
    const answer = await freshAnswer({ cli, verify, bothHalves, savedRows, keptKey, copiesKey, say, looks, options });
    if (!answer) return;
    keepAnswer(answer, keptKey, copiesKey);
    const part = planOf(answer, grouped);
    if (!part || !answer.copies) {
      // Optimizable not looked at is never called nothing (`freeDiskStatus`).
      if (answer.copiesError !== undefined) say(failureWords(answer.copiesError));
      else say({ style: Toast.Style.Success, title: NOTHING_LEFT });
      return;
    }
    return await optimize(
      cli,
      { copies: answer.copies, present: answer.present, at: answer.copiesAt ?? Date.now() },
      part,
      copiesKey,
      say,
      toast,
      options,
    );
  } finally {
    // This press's looks were read here: no opening follows them again.
    for (const token of looks) {
      forgetLookRun("disk", token);
      forgetLookRun("copies", token);
    }
  }
}

/**
 * The freshest answer Mint lets it act on: Free Disk's kept answer while Mint holds its session (14 minutes), a Scan
 * Free Disk started that still runs or just answered, Mint's last Scan (`disk.saved`, from the last day); else a Scan.
 * Optimizable: the copies kept with those rows while Mint holds them, else a look. Undefined when it was said why not.
 */
async function freshAnswer(input: {
  cli: string;
  verify?: Verify;
  bothHalves: boolean;
  savedRows: boolean;
  keptKey: string;
  copiesKey: string;
  say: Say;
  looks: string[];
  options: GetBackOptions;
}): Promise<Answer | undefined> {
  const { cli, verify, bothHalves, savedRows, keptKey, copiesKey, say, looks, options } = input;
  const now = Date.now();
  const kept = keptOnOpen(readRecent<FreeDiskAnswer>(keptKey), lastRunEnded(), undefined, now);
  const pageOptions = bothHalves ? { includeExactDuplicates: true, includeSimilarPhotos: true } : {};

  // A look Free Disk started that still runs, or just answered: followed, not started again.
  const followed = { disk: liveLook("disk"), copies: liveLook("copies") };
  let disk: DiskScan | undefined;
  let diskFrom: Answer["diskFrom"] = "kept";
  let diskAt = now;
  // Not Raycast's own once Mint has scanned since: that Scan is the last one, and `disk.saved` answers for it.
  const newerInMint = savedRows && kept !== undefined && mintScannedSince(kept.at, lastMintScan()?.at);
  if (kept && !newerInMint && canActOn(kept, now) && kept.data.disk.sessionID) {
    disk = kept.data.disk;
    diskAt = kept.at;
  } else if (!followed.disk && savedRows) {
    const saved = await runMintSurface<Partial<DiskScan> & { available: boolean; savedAt?: string }>(
      cli,
      { action: "disk.saved" },
      60_000,
      undefined,
      verify,
    );
    if (saved.available && saved.sessionID && saved.sections) {
      disk = { sessionID: saved.sessionID, notice: saved.notice, sections: saved.sections, keep: saved.keep };
      diskFrom = "saved";
      diskAt = saved.savedAt ? Date.parse(saved.savedAt) : now;
    }
  }

  // Optimizable: copies Mint still holds, kept with rows this press acts on; else a look, beside the Scan if one runs.
  const keptC = disk
    ? keptCopies({
        kept: kept && !looksAgain(kept, now) ? kept : undefined,
        alone: readRecent<CopiesLook>(copiesKey),
        now,
      })
    : undefined;
  const copiesLive = keptC && canActOn({ at: keptC.at }, now) ? keptC : undefined;

  const diskToken = disk ? undefined : (followed.disk?.token ?? newProgressToken());
  const copiesToken = copiesLive ? undefined : (followed.copies?.token ?? newProgressToken());
  const started = Date.now();
  const lookStarts = {
    disk: diskToken ? (followed.disk?.startedAt ?? started) : undefined,
    copies: copiesToken ? (followed.copies?.startedAt ?? started) : undefined,
  };
  const done = { disk: !diskToken, copies: !copiesToken };
  const beat = setInterval(() => {
    const share = (key: "disk" | "copies", durationKey: string) =>
      scanEstimatedFraction((Date.now() - (lookStarts[key] ?? Date.now())) / 1000, expectedDuration(durationKey));
    const p = Math.floor(share("disk", SCAN_KEY) * 100);
    const q = Math.floor(share("copies", OPTIMIZE_KEY) * 100);
    // Free Disk's own words for its looks (`lookLine`).
    const line =
      !done.disk && !done.copies
        ? `Scanning · ${p}% · Optimizable ${q}%`
        : !done.copies
          ? `Scanning Optimizable · ${q}%`
          : !done.disk
            ? `Scanning · ${p}%`
            : undefined;
    if (line)
      say({
        title: freeDiskStatus({
          now: Date.now(),
          reading: false,
          receipts: [],
          listed: false,
          scanning: { line, share: 0 },
        }).title,
      });
  }, options.beatMs ?? 500);
  try {
    const diskLook = diskToken
      ? lookRequest<DiskScan>(
          "disk",
          cli,
          diskToken,
          { action: "disk.scan", progressToken: diskToken, ...pageOptions },
          SCAN_KEY,
          verify,
        ).finally(() => {
          done.disk = true;
        })
      : undefined;
    const copiesLook = copiesToken
      ? lookRequest<OptimizeScan>(
          "copies",
          cli,
          copiesToken,
          {
            action: "disk.optimize.scan",
            progressToken: copiesToken,
            ...(bothHalves ? { includeCompressions: true } : {}),
          },
          OPTIMIZE_KEY,
          verify,
        ).finally(() => {
          done.copies = true;
        })
      : undefined;
    if (diskToken) looks.push(diskToken);
    if (copiesToken) looks.push(copiesToken);
    const [diskAnswer, copiesAnswer] = await Promise.allSettled([diskLook, copiesLook]);
    if (diskLook) {
      if (diskAnswer.status === "rejected") throw diskAnswer.reason;
      disk = diskAnswer.value;
      diskFrom = "scan";
      diskAt = writtenAt(lookAnswerFile(diskToken!)) ?? Date.now();
    }
    if (!disk) throw new Error("Scan again first");
    let copies: OptimizeScan | undefined = copiesLive?.copies;
    let present: OptimizePresent | undefined = copiesLive?.present;
    let copiesAt = copiesLive?.at;
    let copiesError: unknown;
    if (copiesLook) {
      if (copiesAnswer.status === "rejected") copiesError = copiesAnswer.reason;
      else {
        copies = copiesAnswer.value;
        copiesAt = writtenAt(lookAnswerFile(copiesToken!)) ?? Date.now();
        present = undefined;
      }
    }
    // Optimizable's two halves, presented against the rows acted on, as Free Disk presents them.
    let partitioned = !bothHalves || Boolean(present);
    if (bothHalves && copies && copiesLook) {
      try {
        present = await runMintSurface<OptimizePresent>(
          cli,
          {
            action: "disk.optimize.present",
            sessionID: copies.sessionID,
            ...(diskFrom === "kept" ? {} : { diskSessionID: disk.sessionID }),
          },
          60_000,
          undefined,
          verify,
        );
      } catch {
        // Free Disk goes on without it, as here: every copy is listed.
      }
      partitioned = true;
    }
    if (copiesLive && !copiesLook) partitioned = true;
    return {
      disk,
      diskFrom,
      diskAt,
      copies,
      present,
      copiesFrom: copiesLook ? "scan" : copies ? "kept" : undefined,
      copiesAt,
      copiesError,
      partitioned,
    };
  } finally {
    clearInterval(beat);
  }
}

/** What the next opening of Free Disk and Mac Status read, kept as Free Disk keeps its own looks. */
function keepAnswer(answer: Answer, keptKey: string, copiesKey: string) {
  const copiesNew = answer.copiesFrom === "scan";
  if (copiesNew && answer.copies && answer.copiesAt)
    keepLookOf({ copies: answer.copies, present: answer.present, at: answer.copiesAt });
  if (answer.diskFrom === "scan") {
    const next = answerToKeep({
      at: answer.diskAt,
      disk: answer.disk,
      copies: answer.copies,
      present: answer.present,
      partitioned: answer.partitioned,
      diskSession: answer.disk.sessionID,
      copiesSpent: false,
      runEnded: lastRunEnded(),
    });
    if (next) {
      // Mint listed this Scan's Keep for no person (it names this command): Free Disk asks Mint's last Scan as itself
      // beside it and lists that in its place (round 14, `keptGivesWay`).
      const kept: KeptAnswer = { ...next, askedBy: GET_BACK_SPACE };
      keepRecent(keptKey, kept);
      forgetRecent(copiesKey);
      return;
    }
  }
  if (!copiesNew) return;
  const alone = copiesToKeep({
    at: answer.copiesAt ?? Date.now(),
    scanned: false,
    copies: answer.copies,
    present: answer.present,
    partitioned: answer.partitioned,
    copiesSpent: false,
  });
  if (!alone) return;
  dropKeptCopies();
  keepRecent(copiesKey, alone);
}

/**
 * What one press takes: Optimizable's rows as Free Disk ticks them at the start (`sectionsOf` with no tick of the
 * person's, `cleanPlan`), and no other group's. Undefined when there is nothing to take.
 */
export function planOf(answer: Pick<Answer, "disk" | "copies" | "present">, grouped: boolean): Part | undefined {
  const groups = bucketsOf(answer.disk, answer.copies, grouped, answer.present, true)
    .filter((bucket) => bucket.key === "optimizable")
    .map((bucket) => ({
      bucket,
      gone: new Set<string>(),
      reading: false,
      scanning: false,
      answered: Boolean(answer.copies),
      receipt: false,
    }));
  return cleanPlan(sectionsOf(groups, "all", new Map())).find((part) => part.how === "optimize");
}

/** The Optimize, said as Free Disk says its run; at the end, what came back or what stopped it. */
async function optimize(
  cli: string,
  look: AgentCopies,
  part: Part,
  copiesKey: string,
  say: Say,
  toast: Toast,
  options: GetBackOptions,
): Promise<GetBackEnd | undefined> {
  const token = newProgressToken();
  const total = part.entries.length;
  const startedAt = Date.now();
  // The bar's forecast, as Free Disk's (`optimizeEntries`).
  const expected = expectedDuration(OPTIMIZE_RUN_KEY, 30);
  const beat = setInterval(() => {
    const settled = settledCount(token);
    const share = runFraction(settled, total, (Date.now() - startedAt) / 1000, expected);
    // No size while it runs (round 15, VM walk 6 F2): with 19.2 MB of the free week left, "17.8 GB" promised what
    // Mint would not take. What came back is said at the end, in Mint's figures.
    const status = freeDiskStatus({
      now: Date.now(),
      reading: false,
      receipts: [],
      listed: false,
      run: { verb: "Optimizing", done: settled, total, share },
    });
    say({ title: status.title, message: status.subtitle });
  }, options.beatMs ?? 500);
  const weekUsed = (title?: string) => {
    toast.primaryAction = { title: "Open Mint", onAction: () => openMint() };
    say({
      style: Toast.Style.Failure,
      title: title ?? WORDS.reason,
      message: title ? `${WORDS.reason} · ${WORDS.reset}` : WORDS.reset,
    });
  };
  try {
    const outcome = await optimizeCopies(
      {
        cli,
        copies: look.copies,
        present: look.present,
        itemIDs: part.entries.flatMap((entry) => entry.ids),
        progressToken: token,
        copiesKey,
      },
      { verify: options.verify },
    );
    const title =
      outcome.receipt.bytes > 0
        ? freeDiskStatus({ now: Date.now(), reading: false, receipts: [outcome.receipt], listed: false }).title
        : undefined;
    keepLookAfter(look, outcome.done);
    const end = { at: Date.now(), bytes: outcome.receipt.bytes, held: outcome.held };
    if (outcome.held) {
      weekUsed(title);
      return { ...end, left: outcome.heldBytes };
    }
    say({
      style: outcome.problem ? Toast.Style.Failure : Toast.Style.Success,
      title: title ?? (outcome.problem ? COULD_NOT_FINISH : NOTHING_LEFT),
      message: outcome.problem,
    });
    return { ...end, left: outcome.problem ? undefined : 0 };
  } catch (error) {
    // The week's free allowance refused the run: nothing more is sent (never a way around it).
    if (await planRefused(cli, "week", options.verify)) {
      weekUsed();
      return { at: Date.now(), bytes: 0, left: part.entries.reduce((sum, entry) => sum + entry.bytes, 0), held: true };
    }
    say(failureWords(error));
  } finally {
    clearInterval(beat);
  }
}

/** Takes the one-run latch; "busy" when a run that still beats holds it. */
function takeLatch(now: number): { release: () => void } | "busy" | "failed" {
  const file = LATCH_FILE();
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  } catch {
    return "failed";
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      closeSync(openSync(file, "wx", 0o600));
      const beat = setInterval(() => {
        try {
          const at = new Date();
          utimesSync(file, at, at);
        } catch {
          // Let go meanwhile: the run goes on, and the next press may start.
        }
      }, LATCH_BEAT_MS);
      return {
        release: () => {
          clearInterval(beat);
          rmSync(file, { force: true });
        },
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") return "failed";
      const beatAt = writtenAt(file);
      if (beatAt !== undefined && now - beatAt < LATCH_STALE_MS) return "busy";
      rmSync(file, { force: true });
    }
  }
  return "busy";
}

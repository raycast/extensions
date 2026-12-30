import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot } from "../lib/download-session.js";
import {
  CLAIMED_FILE,
  GalleryValue,
  JOB_FILE,
  JOB_KINDS,
  JobError,
  JobResult,
  JobSpec,
  JobState,
  LiveState,
  PAUSED_FILE,
  PausedMarker,
  ProcessRef,
  RESULT_FILE,
  resumeClaims,
  STATE_FILE,
  VIEW_FILE,
  WATCH_FILE,
  WATCH_FRESH_MS,
  ageMs,
  asGallery,
  asVideo,
  discardGifWork,
  isLiveSpec,
  isPausableSpec,
  latestRecovery,
  publishJsonExclusive,
  publishPaused,
  readJson,
  readStopMode,
  recoveryFile,
  startOwner,
  writeJsonAtomic,
} from "../lib/jobs/files.js";
import { pauseQueuedForSite } from "../lib/jobs/client.js";
import { notifyBatchIfDone } from "../lib/jobs/batch-notify.js";
import { GalleryDownloadError } from "../lib/gallerydl.js";
import { StreamNotStartedError } from "../lib/live.js";
import { FinishError } from "../lib/live-finish.js";
import { describeJobOutcome } from "../lib/job-outcome.js";
import { processStartTime } from "../lib/jobs/process.js";
import { libraryRoot } from "../lib/library.js";
import { offerFiles, ordersOf, startReader } from "../lib/library-queue.js";
import { checkLink } from "../lib/link-check.js";
import {
  AbortError,
  KILL_GRACE_MS,
  OnSpawn,
  PausedError,
  killProcessGroup,
  killProcessTree,
  waitForGroupGone,
} from "../lib/run.js";
import { siteOf } from "../lib/site.js";
import { isSiteBlock } from "../lib/site-block.js";
import { NoTranscriptError } from "../lib/transcript-core.js";
import { LocalTranscriptError } from "../lib/local-transcript.js";
import {
  CleanupState,
  LiveStreamError,
  VideoDownloadResult,
  emptyCleanup,
  removePartialDownloads,
  withoutSavedFiles,
  coverFolderPart,
  discardCoverFolderOf,
  partsOf,
} from "../lib/ytdlp.js";
import { notify as systemNotify } from "./notify.js";
import {
  InterruptedRecordingError,
  PartsKeptError,
  RunnerContext,
  RunnerDeps,
  finishInterrupted,
  runSpec,
  savedOf,
} from "./runners.js";

// The worker runs a download job after Raycast has closed. Nothing may assume it is alive, so what it writes to the job
// folder is its whole contract: state.json while it runs (progress, heartbeat, the tool's pid, what a stop would have
// to undo) and result.json once it is done.

export const HEARTBEAT_MS = 2000;
export const STATE_WRITE_MS = 250;
export const STOP_POLL_MS = 300;
export { WATCH_FRESH_MS };

const RESULT_ATTEMPTS = 5;
const RESULT_RETRY_MS = 200;
const NOTIFY_TITLE = "The Downloader";

function jobError(error: unknown): JobError {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof PartsKeptError) return { name: "AbortError", message, kept: error.kept };
  if (error instanceof AbortError) return { name: "AbortError", message };
  if (error instanceof LiveStreamError) return { name: "LiveStreamError", message };
  // A recording that could not be finished: the files that hold it are named, and nothing was deleted.
  if (error instanceof FinishError) return { name: "FinishError", message, kept: error.kept };
  if (error instanceof StreamNotStartedError) return { name: "StreamNotStartedError", message };
  // A recording whose worker died and that could not be finished afterwards.
  if (error instanceof InterruptedRecordingError) return { name: "InterruptedError", message, kept: error.kept };
  // The files saved before it failed are part of what the outcome says.
  if (error instanceof GalleryDownloadError) return { name: "GalleryDownloadError", message, files: error.files };
  // No captions is worded apart from a failed download, by why there are none.
  if (error instanceof NoTranscriptError) return { name: "NoTranscriptError", message, reason: error.reason };
  // A transcript made on this computer that could not be: the step says how it is worded.
  if (error instanceof LocalTranscriptError) return { name: "LocalTranscriptError", message, step: error.step };
  return { name: "Error", message };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Publish the result unless the job already has one: a command that judged this worker dead may have written (and even
 * claimed) an interrupted result, which the user has been told about and which must stand. False when it was not
 * published. The result is the contract, so a failed write (a reader holding the file open on Windows) is tried again;
 * a result that is already there is a final answer.
 */
async function writeResult(dir: string, result: JobResult): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    try {
      if (fs.existsSync(path.join(dir, CLAIMED_FILE))) return false;
      return publishJsonExclusive(path.join(dir, RESULT_FILE), result);
    } catch (error) {
      if (attempt >= RESULT_ATTEMPTS) throw error;
      await sleep(RESULT_RETRY_MS);
    }
  }
}

/**
 * End the tools with these pids, and what they started (`SIGTERM` unless told otherwise). Synchronous on POSIX, so
 * it works from an `exit` listener. Only for this worker's own children that have not been reaped: their pids cannot
 * have been given to anyone else.
 */
export function endTools(pids: Iterable<number>, signal?: NodeJS.Signals): void {
  for (const pid of pids) {
    killProcessTree(
      {
        pid,
        kill: (sig?: NodeJS.Signals | number) => {
          try {
            return process.kill(pid, sig);
          } catch {
            return false;
          }
        },
      },
      signal,
    );
  }
}

/** How a run ended, for what the worker does on its way out: the site of a job the site refused, to hold its queue. */
export type RunJobEnd = { blockedSite?: string };

/**
 * What a paused run leaves to undo for a stop of the paused job: its partial files and the cover folder they are in,
 * nothing to put back.
 */
function keptCleanup(state: CleanupState | undefined): CleanupState {
  return {
    ...emptyCleanup(),
    destinations: [...(state?.destinations ?? [])],
    mergeTargets: [...(state?.mergeTargets ?? [])],
    extras: [...(state?.extras ?? [])],
    ...(state ? coverFolderPart(state) : {}),
    ...(state ? partsOf(state) : {}),
  };
}

const unique = (items: string[]) => [...new Set(items)];

/** A previous run's partial files with this run's state: a stop after a resume removes what either run left. */
function mergeCleanup(previous: CleanupState, current: CleanupState): CleanupState {
  return {
    destinations: unique([...previous.destinations, ...current.destinations]),
    mergeTargets: unique([...previous.mergeTargets, ...current.mergeTargets]),
    extras: unique([...previous.extras, ...current.extras]),
    touched: [...current.touched],
    shield: current.shield.map((image) => ({ ...image })),
    // One download has one cover folder (named after it), which the runs after a resume share.
    ...coverFolderPart({
      coverFolder: current.coverFolder ?? previous.coverFolder,
      finished: unique([...(previous.finished ?? []), ...(current.finished ?? [])]),
    }),
    // A direct file's one part, which a run reports gone once the file has its name: the current run's word stands.
    ...partsOf(current.parts !== undefined ? current : previous),
  };
}

/**
 * True when the job ended because its site refused (HTTP 429, a bot check): a list the site stopped, or a failure
 * whose words say so. A stop, a pause or an interruption is no answer from the site.
 */
export function endedWithSiteBlock(spec: JobSpec, outcome: JobResult["outcome"]): boolean {
  if (outcome.ok) {
    if (spec.kind !== "video") return false;
    const value = outcome.value as VideoDownloadResult;
    return Boolean(value.blocked) || (value.failure !== undefined && isSiteBlock(value.failure));
  }
  if (outcome.error.name === "AbortError" || outcome.error.name === "InterruptedError") return false;
  return isSiteBlock(outcome.error.message);
}

/**
 * The site to hold the waiting jobs of, when the job in `dir` has a result that says the site refused it: for a worker
 * on its way out after a crash, which cannot know whether the run held them before it wrote the result.
 */
export function blockedSiteOf(dir: string): string | undefined {
  try {
    const spec = readJson<JobSpec>(path.join(dir, JOB_FILE));
    const result =
      readJson<JobResult>(path.join(dir, CLAIMED_FILE)) ?? readJson<JobResult>(path.join(dir, RESULT_FILE));
    if (!spec || !result || !spec.init) return undefined;
    return endedWithSiteBlock(spec, result.outcome) ? siteOf(spec.init.url) || undefined : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Run the job in `dir` to its end. Leaves a result.json, unless the job was paused (then a `paused` marker, and the
 * last state naming the partial files) or was not this worker's to run; never throws for a failed download.
 */
export async function runJob(
  dir: string,
  deps?: {
    notify?: (title: string, message: string) => Promise<void>;
    processStartTime?: (pid: number) => Promise<string | undefined>;
    runners?: RunnerDeps;
    /**
     * Which finish of a dead recording this worker was started as (`recovering.<n>`, passed by the command that
     * made that mark); 0 or none for the job's own run.
     */
    recovery?: number;
    /**
     * The start this worker was started for (`run:<id>`, the name in the `started` marker that start made). Once the
     * marker names another start, the job was paused and resumed and another worker runs it: this one leaves without
     * a result and without touching the job's files. None for a worker started without one (a recording, a recovery,
     * or a command of the previous version), which runs as before.
     */
    run?: string;
  },
): Promise<RunJobEnd> {
  const startTime = deps?.processStartTime ?? processStartTime;
  const order = readJson<JobSpec>(path.join(dir, JOB_FILE));
  if (!order) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  // A link that turns out to be images or a video becomes such a job as it starts (`ImagesInstead`, `VideoInstead`).
  let spec: JobSpec = order;
  // An order from a newer version, or a broken one, is not guessed at: nothing is run and nothing is written.
  if (!(JOB_KINDS as readonly string[]).includes(spec.kind)) throw new Error(`Unsupported job kind in ${dir}`);
  // A second worker on a finished job must neither run the download again nor overwrite its result.
  if (fs.existsSync(path.join(dir, RESULT_FILE)) || fs.existsSync(path.join(dir, CLAIMED_FILE))) return {};
  const isLive = isLiveSpec(spec);
  const run = isLive ? undefined : deps?.run;
  // Started for a run that is over: a worker that came up late, after its job was paused (judged dead), resumed and
  // started again. The newer worker runs it; this one must not run the download beside it, nor mark anything.
  const lostRun = () => run !== undefined && startOwner(dir, run) === "other";
  if (lostRun()) return {};
  // Only a video or a gallery listens for a pause; every other kind runs on (a recording has Stop and Save).
  let pausable = isPausableSpec(spec);
  // Paused before this worker came up (a pump started it as the job was paused): nothing is run and nothing deleted,
  // and the job stays paused. A pause asked of a job whose worker had not started yet is marked here.
  // A job a resume has taken (RESUMING_FILE) is still paused until that resume has queued it.
  if (!isLive && (fs.existsSync(path.join(dir, PAUSED_FILE)) || resumeClaims(dir).length > 0)) return {};
  if (pausable && readStopMode(dir) === "pause") {
    publishPaused(dir, "user");
    return {};
  }
  // A recording whose worker died is finished by a worker a settling command started for it, as attempt n (marked by
  // `recovering.<n>`, and told n by that command, not left to read the marks: a worker that boots late, after a
  // Mac slept right after its start, would read a later attempt's number and finish the recording beside it).
  // A worker whose attempt is no longer the newest leaves everything as it is: the newest one finishes it.
  const recovery = isLive ? (deps?.recovery ?? 0) : 0;
  if (isLive && latestRecovery(dir).attempt !== recovery) return {};

  let session: DownloadSession | undefined;
  const controller = new AbortController();
  // A live recording is ended in two ways: a finish keeps it, a cancel (`controller`) discards it.
  const finisher = new AbortController();
  const releaser = new AbortController();
  // A recovery worker finishes the files the dead one's state named; a later attempt marked while this worker runs
  // means this one was judged dead too, and it lets go.
  const stateFile = path.join(dir, STATE_FILE);
  // Read before this worker writes its own: it names the files of the recording to finish.
  const before = recovery > 0 ? readJson<JobState>(stateFile) : undefined;
  let live: LiveState | undefined = before?.live;
  // A resumed download: the paused run's last state names the partial files it left and how many files it saved.
  // Its files stay this job's until it ends, so a stop after the resume removes what either run left.
  const previous = isLive ? undefined : readJson<JobState>(stateFile);
  const carried = previous?.runId === spec.runId ? previous : undefined;
  const previousCleanup = keptCleanup(carried?.cleanup);
  const previousSaved = carried?.savedCount ?? 0;
  // A video's saved files, by name, so a file a resumed run reports again is counted once. A state from before names
  // were kept counts its files by number.
  let savedFiles = [...(carried?.savedFiles ?? [])];
  const earlierUnnamed = Math.max(0, previousSaved - savedFiles.length);
  const resultFile = path.join(dir, RESULT_FILE);
  const claimedFile = path.join(dir, CLAIMED_FILE);
  let worker: ProcessRef = { pid: process.pid, startedAt: "" };
  let children: ProcessRef[] = [];
  // Not the videos that are finished: see `withoutSavedFiles`.
  const unfinished = (state: CleanupState): CleanupState => ({
    ...state,
    destinations: withoutSavedFiles(state.destinations, savedFiles),
  });
  let cleanup = unfinished(mergeCleanup(previousCleanup, emptyCleanup()));
  let fileSavedCount = previousSaved;
  // A pause: the runner ends its tool and keeps its partial files (`pauseSignal`).
  const pauser = new AbortController();
  // Set when the run ended on a pause: no result is written, only the paused marker, with this reason.
  let pausedRun = false;
  let pausedReason: PausedMarker["reason"] = "user";
  // Set once the download has settled: from then on only the final state is written.
  let ended = false;
  let lastStateWrite = 0;
  let stateTimer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let stopPoll: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;
  // The tools this run started and that may still be running. A worker that crashes would leave them working on
  // unseen (each has its own process group), so the exit listener below ends them. Emptied once the download has
  // settled: by then they have exited and been reaped, and their pids may belong to someone else.
  const tools = new Set<number>();
  const onExit = () => endTools(tools);
  let lookingUp = false;

  const writeState = () => {
    if (stateTimer) {
      clearTimeout(stateTimer);
      stateTimer = undefined;
    }
    // The attempt counts even when it fails: otherwise a failing write would be tried again on every progress change.
    lastStateWrite = Date.now();
    try {
      // No session means its construction failed; the result says why. A worker that let go of its recording
      // writes nothing more: the state is the finishing worker's now.
      if (!session || releaser.signal.aborted) return;
      const state: JobState = {
        schema: 1,
        runId: spec.runId,
        worker,
        heartbeatAt: Date.now(),
        snapshot: session.getSnapshot(),
        savedCount: fileSavedCount,
        ...(savedFiles.length > 0 ? { savedFiles } : {}),
        children,
        cleanup,
        ...(live ? { live } : {}),
      };
      writeJsonAtomic(stateFile, state);
    } catch {
      // A failed write must not end the download; the next change or heartbeat tries again.
    }
  };
  // Progress arrives many times a second; readers only need a few frames.
  const onSessionChange = () => {
    if (ended || stateTimer) return;
    const wait = STATE_WRITE_MS - (Date.now() - lastStateWrite);
    if (wait <= 0) writeState();
    else stateTimer = setTimeout(writeState, wait);
  };
  // A recording declared over elsewhere: its tools end at once and nothing is finished or deleted here, since whoever
  // declared it finishes it from what is on disk.
  // A tool that ignores the SIGTERM (a wait, a stuck network call) gets SIGKILL after the grace, as a stop's does:
  // otherwise it would keep the worker, and the files, busy. Only tools that have not exited are still in `tools`.
  let releaseKill: ReturnType<typeof setTimeout> | undefined;
  // On POSIX, until every group of the released tools is empty: the worker does not leave before.
  let releasing: Promise<void> | undefined;
  const release = () => {
    if (releaser.signal.aborted) return;
    releaser.abort();
    const groups = [...tools];
    endTools(tools);
    if (process.platform === "win32") {
      releaseKill = setTimeout(() => endTools(tools, "SIGKILL"), KILL_GRACE_MS);
      releaseKill.unref?.();
      return;
    }
    // By group, not by the tools that have not exited: yt-dlp leaves at once while its ffmpeg may go on writing the
    // files whoever took the recording over is finishing. Each group is looked at every GROUP_POLL_MS from the moment
    // it was signalled, so the SIGKILL goes to a group that has had a member all along (see killProcessGroup).
    releasing = Promise.all(
      groups.map(async (pgid) => {
        if (await waitForGroupGone(pgid, KILL_GRACE_MS)) return;
        killProcessGroup(pgid);
        await waitForGroupGone(pgid, KILL_GRACE_MS);
      }),
    ).then(() => undefined);
  };
  // A result written by someone else means the job was declared over (its worker was judged dead, or a stop of it
  // was taken as one of a job without a worker): stop as for a stop file, so the tool does not run on unseen.
  //
  // What the stop file asks for (`requestStop` writes it whole under a temporary name, so an empty file is never one
  // caught half written): a recording takes `finish` (Stop and Save) and a cancel (Discard Recording) and nothing
  // else, so a pause or a word it does not know never discards it. A video or a gallery takes `pause` as a pause;
  // any other kind runs on through one. Anything else is a cancel of a download.
  const checkStop = () => {
    if (isLive && fs.existsSync(recoveryFile(dir, recovery + 1))) return release();
    // Another worker runs this job now (see `lostRun`): the tool ends, and nothing is kept, removed or written here.
    if (!isLive) {
      if (releaser.signal.aborted) return;
      if (lostRun()) return release();
    }
    if (fs.existsSync(resultFile) || fs.existsSync(claimedFile)) {
      if (isLive) release();
      else controller.abort();
      return;
    }
    const mode = readStopMode(dir);
    if (mode === undefined) return;
    if (isLive) {
      if (mode === "finish") finisher.abort("finish");
      else if (mode === "cancel") controller.abort();
      return;
    }
    if (mode === "pause") {
      if (pausable) pauser.abort();
      return;
    }
    controller.abort();
  };
  // Once the download has ended a signal has nothing left to stop, but the handler stays until result.json is
  // written: without one, SIGTERM or SIGINT would end the worker between its final state and its result. A signal to
  // the worker of a recording (a logout, or a stop that had to end a worker) saves it, unless a cancel is asked for.
  // A worker asked to pause that is ended by the command after the grace (it was slow to answer) pauses all the same:
  // the person asked to keep the files.
  const onSignal = () => {
    if (ended) return;
    if (!isLive) {
      if (releaser.signal.aborted) return;
      if (pausable && readStopMode(dir) === "pause") pauser.abort();
      else controller.abort();
      return;
    }
    checkStop();
    if (!controller.signal.aborted) finisher.abort("stopped");
  };
  // Installed before the first await, so there is no moment in which a signal ends the worker without a result.
  process.on("SIGTERM", onSignal);
  process.on("SIGINT", onSignal);
  process.on("exit", onExit);

  // A start time the lookup could not read leaves a process whose identity can never be proven: the worker would read
  // as dead some minutes after a long sleep, and its tool could never be stopped by recovery. So each heartbeat tries
  // again for what is still missing, and writes the state as soon as it has it.
  const retryLookups = async () => {
    if (lookingUp || ended) return;
    if (worker.startedAt !== "" && children.every((child) => child.startedAt !== "")) return;
    lookingUp = true;
    try {
      let found = false;
      if (worker.startedAt === "") {
        const startedAt = await startTime(worker.pid);
        if (startedAt && !ended) {
          worker = { ...worker, startedAt };
          found = true;
        }
      }
      for (const child of children) {
        // Only a tool that has not exited: a reaped tool's pid may name another process by now.
        if (child.startedAt !== "" || !tools.has(child.pid)) continue;
        const startedAt = await startTime(child.pid);
        if (!startedAt || ended || !tools.has(child.pid)) continue;
        children = children.map((c) => (c.pid === child.pid && c.startedAt === "" ? { ...c, startedAt } : c));
        found = true;
      }
      if (found && !ended) writeState();
    } catch {
      /* the next heartbeat tries again */
    } finally {
      lookingUp = false;
    }
  };

  let outcome: JobResult["outcome"];
  let savedCount = 0;
  let published = false;
  try {
    try {
      session = new DownloadSession(spec.init);
      // A recording finished after its worker died goes on from where that worker's progress left it.
      if (before?.snapshot) session.adopt(before.snapshot);
      // Before anything slow: a job without a state is taken for dead after a few seconds, and on Windows asking when
      // this process started takes a PowerShell, which on a cold or busy computer can take longer than that.
      writeState();
      unsubscribe = session.subscribe(onSessionChange);
      heartbeat = setInterval(() => {
        if (ended) return;
        writeState();
        void retryLookups();
      }, HEARTBEAT_MS);
      stopPoll = setInterval(checkStop, STOP_POLL_MS);
      checkStop();
      // When this process started, for proving later that it is still this one. The download doesn't wait for it.
      void retryLookups();

      try {
        const onSpawn = (pid: number) => {
          tools.add(pid);
          void startTime(pid).then((startedAt) => {
            // The tool may be gone already; a child recorded after the final state would outlive the run.
            if (ended) return;
            children = [...children, { pid, startedAt: startedAt ?? "" }];
            // At once, not throttled: a worker killed before this write would leave a tool nobody knows about.
            writeState();
          });
          // Exited: its pid may soon be another process's, which neither the crash handler nor a release may
          // signal. A recording's finish can run for minutes after its recorder has exited.
          return () => tools.delete(pid);
        };
        const asked = await askedSpec(spec, { signal: controller.signal, onSpawn });
        if (asked && asked.kind === spec.kind) {
          spec = asked;
          try {
            writeJsonAtomic(path.join(dir, JOB_FILE), spec);
          } catch {
            /* a resume asks again */
          }
        } else if (asked) {
          spec = asked;
          pausable = isPausableSpec(spec);
          writeJsonAtomic(path.join(dir, JOB_FILE), spec);
          unsubscribe?.();
          session = new DownloadSession(spec.init);
          unsubscribe = session.subscribe(onSessionChange);
          writeState();
        }
        const ctx: RunnerContext = {
          session,
          signal: controller.signal,
          ...(pausable ? { pauseSignal: pauser.signal } : {}),
          dir,
          onFileSaved: (count, filePath) => {
            // A resumed run goes on from the files the paused runs saved. A file it names is counted once, whichever
            // runs reported it.
            if (filePath === undefined) {
              fileSavedCount = previousSaved + count;
              return;
            }
            if (!savedFiles.includes(filePath)) savedFiles = [...savedFiles, filePath];
            fileSavedCount = earlierUnnamed + savedFiles.length;
            cleanup = unfinished(cleanup);
          },
          ...(previousSaved > 0 ? { earlier: { count: previousSaved, files: [...savedFiles] } } : {}),
          onSpawn,
          onCleanupState: (state) => {
            if (ended) return;
            cleanup = unfinished(mergeCleanup(previousCleanup, state));
            writeState();
          },
          ...(spec.kind === "file" || (spec.kind === "video" && spec.gif) ? { releaseSignal: releaser.signal } : {}),
          ...(isLive
            ? {
                finishSignal: finisher.signal,
                releaseSignal: releaser.signal,
                onLive: (state: LiveState) => {
                  if (ended) return;
                  live = state;
                  // At once: a settle after a crash finds the recording by these files.
                  writeState();
                },
              }
            : {}),
        };
        const value =
          recovery > 0 && spec.kind === "video"
            ? await finishInterrupted(spec, before?.live?.leftovers ?? [], ctx)
            : await runSpec(spec, ctx, deps?.runners);
        outcome = { ok: true, value };
      } catch (error) {
        if (error instanceof PausedError && !controller.signal.aborted) {
          pausedRun = true;
          // A pause the download asked for itself (its connection stayed lost); the person's pause, even one that came
          // while it waited to reconnect, stays theirs.
          if (error.reason === "interrupted" && !pauser.signal.aborted) pausedReason = "interrupted";
          outcome = { ok: false, error: { name: "AbortError", message: "paused" } };
        } else if (error instanceof PausedError) {
          // A stop came while the run was pausing: it is a stop, and what the pause kept goes with it.
          outcome = { ok: false, error: jobError(new AbortError()) };
        } else {
          outcome = { ok: false, error: jobError(error) };
        }
      } finally {
        // Every runner settles once its tool has exited.
        tools.clear();
      }
    } catch (error) {
      // Anything unexpected still ends in a result, so no reader waits for a worker that is gone.
      outcome = {
        ok: false,
        error: { name: "Error", message: error instanceof Error ? error.message : String(error) },
      };
    } finally {
      ended = true;
      if (stateTimer) clearTimeout(stateTimer);
      stateTimer = undefined;
      if (heartbeat) clearInterval(heartbeat);
      if (stopPoll) clearInterval(stopPoll);
      unsubscribe?.();
    }

    // Another worker took the job over while this one ran (see `lostRun`): its state, its files and its result are
    // that worker's.
    if (!isLive && !releaser.signal.aborted && lostRun()) releaser.abort();
    if (!isLive && releaser.signal.aborted) return {};
    children = [];
    if (pausedRun) {
      // Paused: the tool has exited and the shielded pictures are back. The last state names the partial files
      // (this run's and the paused runs' before it) for a stop of the paused job to remove, and nothing to put back;
      // the marker comes after it, so whoever finds the job paused finds that state. No result: the job goes on.
      writeState();
      // A stop or a settle that declared the job over meanwhile has the last word; its result stands.
      if (fs.existsSync(resultFile) || fs.existsSync(claimedFile)) return {};
      publishPaused(dir, pausedReason);
      // Nobody asked for this pause, so somebody is told: the person who paused a download knows.
      if (pausedReason === "interrupted") await tellInterrupted(dir, spec, deps?.notify ?? systemNotify);
      return {};
    }
    // A stop: the runner removed what this run left, and what the paused runs before it left goes too, as does what
    // this run kept when the stop came as it was pausing (the runner's last report named it).
    if (pausable && !outcome.ok && outcome.error.name === "AbortError") {
      if (spec.kind === "video" && spec.gif) discardGifWork(dir);
      removePartialDownloads(cleanup.destinations, cleanup.mergeTargets, [...cleanup.extras, ...(cleanup.parts ?? [])]);
      // The cover folder a paused run kept its partial files in, which this run's own end may not have seen.
      discardCoverFolderOf(cleanup);
    }
    // A resumed gallery says how many files it saved in all its runs, not in the last one.
    if (spec.kind === "gallery" && previousSaved > 0) outcome = withEarlierFiles(outcome, previousSaved);
    // The tool has exited and the runner has undone what it had to: a reader running `cleanUpRun` on an older state
    // would delete a picture the runner already put back. So the last state says there is nothing left, before the
    // result.
    cleanup = emptyCleanup();
    writeState();

    const snapshot: DownloadSnapshot = finalSnapshot(session, spec);
    savedCount = Math.max(fileSavedCount, savedOf(spec, outcome));
    // Let go of: whoever took the recording over writes its result.
    // A later attempt marked since the last poll took the recording over as well.
    const superseded = isLive && fs.existsSync(recoveryFile(dir, recovery + 1));
    // The site refused: the jobs waiting for it are held before the result says this job is over. From that moment
    // its slot reads as free, and any pump (a watcher's, another worker's, a view's) would start the next one for the
    // same site into the block; held first, none can.
    if (!releaser.signal.aborted && !superseded && endedWithSiteBlock(spec, outcome)) {
      const site = siteOf(spec.init.url);
      if (site) await pauseQueuedForSite(path.dirname(path.resolve(dir)), site);
    }
    published =
      !releaser.signal.aborted &&
      !superseded &&
      (await writeResult(dir, {
        schema: 1,
        runId: spec.runId,
        finishedAt: Date.now(),
        savedCount,
        outcome,
        // Still `running`: the command or the settle step ends it with the final wording.
        snapshot,
      }));
    if (published) addToLibrary(dir, spec, { outcome, snapshot, savedCount, finishedAt: Date.now() });
  } finally {
    // A worker that let go does not leave its tools' groups behind.
    await releasing;
    process.off("SIGTERM", onSignal);
    process.off("SIGINT", onSignal);
    process.off("exit", onExit);
    if (releaseKill) clearTimeout(releaseKill);
  }

  // An unpublished result means the job was already reported as interrupted; a notification would contradict it.
  if (!published) return {};
  // The site refused: the jobs waiting for it were held above, before the result.
  const end: RunJobEnd = endedWithSiteBlock(spec, outcome) ? { blockedSite: siteOf(spec.init.url) || undefined } : {};
  // One of several links queued together: the batch gets one notification, once its last job has ended.
  if (spec.batch) {
    if (spec.batch.notify) {
      try {
        await notifyBatchIfDone(path.dirname(path.resolve(dir)), spec.batch.id, deps?.notify ?? systemNotify);
      } catch {
        /* the result is written; a notification that fails changes nothing */
      }
    }
    return end;
  }
  if (!spec.notify) return end;
  // A command that is watching, or only showing the job, shows the outcome itself.
  try {
    const fresh = (file: string) => {
      const age = ageMs(path.join(dir, file));
      return age !== undefined && age <= WATCH_FRESH_MS;
    };
    if (fresh(WATCH_FILE) || fresh(VIEW_FILE)) return end;
    // The same words the history entry gets: a list cut short or a file followed by an error is no plain success.
    const said = describeJobOutcome(spec, { outcome, savedCount });
    // The person stopped it; they know.
    if (said.status === "cancelled") return end;
    await (deps?.notify ?? systemNotify)(NOTIFY_TITLE, said.message ? `${said.title} · ${said.message}` : said.title);
  } catch {
    /* the result is written; a notification that fails changes nothing */
  }
  return end;
}

/**
 * The job its link calls for, once the tools were asked what it holds: a gallery's where gallery-dl lists images, a
 * video's where yt-dlp reads the page as a video of its site (see `ImagesInstead`, `VideoInstead`), else the job as
 * ordered. That one is asked about no more, so a download resumed after a pause goes on as what it was started as.
 * Undefined for a job with nothing to ask.
 */
async function askedSpec(spec: JobSpec, o: { signal: AbortSignal; onSpawn: OnSpawn }): Promise<JobSpec | undefined> {
  if (spec.kind !== "video" && spec.kind !== "website") return undefined;
  const { images } = spec;
  const video = spec.kind === "website" ? spec.video : undefined;
  if (!images && !video) return undefined;
  const { source } = await checkLink(
    spec.init.url,
    {
      gallery: images && { binaryPath: images.binaryPath, cookiesFromBrowser: images.options.cookiesFromBrowser },
      video:
        video && fs.existsSync(video.options.ffmpegPath)
          ? { binaryPath: video.binaryPath, ...video.options }
          : undefined,
    },
    o,
  );
  if (source === "gallery" && images) return asGallery(spec, images);
  if (source === "video" && video) return asVideo(spec, video);
  const ordered = { ...spec };
  delete ordered.images;
  if (ordered.kind === "website") delete ordered.video;
  return ordered;
}

/** Have what was saved read into the library, when it is on (see library-queue.ts): by a process of its own. */
function addToLibrary(dir: string, spec: JobSpec, result: Parameters<typeof ordersOf>[1]): void {
  try {
    const root = libraryRoot(path.dirname(path.dirname(path.resolve(dir))));
    if (offerFiles(root, ordersOf(spec, result)) > 0) startReader(root);
  } catch {
    /* the download is saved all the same */
  }
}

/** What the one notification of a download that paused itself says. */
export const INTERRUPTED_NOTICE = "Download Paused · The connection was lost. Resume it in Download History.";

/**
 * A download that paused itself after its connection stayed lost: its own notification (unless a command watches or
 * shows it, and says so itself), or, for a batch's job, the batch's, which counts it as paused (see `batchCounts`).
 */
async function tellInterrupted(
  dir: string,
  spec: JobSpec,
  notify: (title: string, message: string) => Promise<void>,
): Promise<void> {
  try {
    if (spec.batch) {
      if (spec.batch.notify) await notifyBatchIfDone(path.dirname(path.resolve(dir)), spec.batch.id, notify);
      return;
    }
    if (!spec.notify) return;
    const fresh = (file: string) => {
      const age = ageMs(path.join(dir, file));
      return age !== undefined && age <= WATCH_FRESH_MS;
    };
    if (fresh(WATCH_FILE) || fresh(VIEW_FILE)) return;
    await notify(NOTIFY_TITLE, INTERRUPTED_NOTICE);
  } catch {
    /* the marker is written; a notification that fails changes nothing */
  }
}

/** A gallery's value, or its error, with the files the paused runs before this one saved. */
function withEarlierFiles(outcome: JobResult["outcome"], earlier: number): JobResult["outcome"] {
  if (outcome.ok) {
    const value = outcome.value as GalleryValue;
    return { ok: true, value: { ...value, files: value.files + earlier } };
  }
  if (outcome.error.name !== "GalleryDownloadError") return outcome;
  return { ok: false, error: { ...outcome.error, files: (outcome.error.files ?? 0) + earlier } };
}

/** The session's last frame; when the session never came to be, a fresh one's, and failing that the order itself. */
function finalSnapshot(session: DownloadSession | undefined, spec: JobSpec): DownloadSnapshot {
  try {
    return (session ?? new DownloadSession(spec.init, spec.createdAt)).getSnapshot();
  } catch {
    return {
      ...spec.init,
      status: "running",
      stage: "prepare",
      streams: 1,
      streamIndex: 0,
      streamBytes: [],
      speedSamples: [],
      items: 0,
      itemSamples: [],
      startedAt: spec.createdAt,
    };
  }
}

import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot } from "../lib/download-session.js";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JOB_KINDS,
  JobError,
  JobResult,
  JobSpec,
  JobState,
  LiveState,
  ProcessRef,
  RESULT_FILE,
  STATE_FILE,
  STOP_FILE,
  VIEW_FILE,
  WATCH_FILE,
  ageMs,
  isLiveSpec,
  latestRecovery,
  publishJsonExclusive,
  readJson,
  recoveryFile,
  writeJsonAtomic,
} from "../lib/jobs/files.js";
import { GalleryDownloadError } from "../lib/gallerydl.js";
import { StreamNotStartedError } from "../lib/live.js";
import { FinishError } from "../lib/live-finish.js";
import { describeJobOutcome } from "../lib/job-outcome.js";
import { processStartTime } from "../lib/jobs/process.js";
import { AbortError, KILL_GRACE_MS, killProcessGroup, killProcessTree, waitForGroupGone } from "../lib/run.js";
import { NoTranscriptError } from "../lib/transcript-core.js";
import { LiveStreamError, emptyCleanup } from "../lib/ytdlp.js";
import { notify as systemNotify } from "./notify.js";
import {
  InterruptedRecordingError,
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
export const WATCH_FRESH_MS = 5000;

const RESULT_ATTEMPTS = 5;
const RESULT_RETRY_MS = 200;
const NOTIFY_TITLE = "The Downloader";

function jobError(error: unknown): JobError {
  const message = error instanceof Error ? error.message : String(error);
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

/** Run the job in `dir` to its end. Always leaves a result.json; never throws for a failed download. */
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
  },
): Promise<void> {
  const startTime = deps?.processStartTime ?? processStartTime;
  const spec = readJson<JobSpec>(path.join(dir, JOB_FILE));
  if (!spec) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  // An order from a newer version, or a broken one, is not guessed at: nothing is run and nothing is written.
  if (!(JOB_KINDS as readonly string[]).includes(spec.kind)) throw new Error(`Unsupported job kind in ${dir}`);
  // A second worker on a finished job must neither run the download again nor overwrite its result.
  if (fs.existsSync(path.join(dir, RESULT_FILE)) || fs.existsSync(path.join(dir, CLAIMED_FILE))) return;
  const isLive = isLiveSpec(spec);
  // A recording whose worker died is finished by a worker a settling command started for it, as attempt n (marked by
  // `recovering.<n>`, and told n by that command, not left to read the marks: a worker that boots late, after a
  // Mac slept right after its start, would read a later attempt's number and finish the recording beside it).
  // A worker whose attempt is no longer the newest leaves everything as it is: the newest one finishes it.
  const recovery = isLive ? (deps?.recovery ?? 0) : 0;
  if (isLive && latestRecovery(dir).attempt !== recovery) return;

  let session: DownloadSession | undefined;
  const controller = new AbortController();
  // A live recording is ended in two ways: a finish keeps it, a cancel (`controller`) discards it.
  const finisher = new AbortController();
  const releaser = new AbortController();
  let live: LiveState | undefined;
  // A recovery worker finishes the files the dead one's state named; a later attempt marked while this worker runs
  // means this one was judged dead too, and it lets go.
  const stateFile = path.join(dir, STATE_FILE);
  // Read before this worker writes its own: it names the files of the recording to finish.
  const before = recovery > 0 ? readJson<JobState>(stateFile) : undefined;
  const stopFile = path.join(dir, STOP_FILE);
  const resultFile = path.join(dir, RESULT_FILE);
  const claimedFile = path.join(dir, CLAIMED_FILE);
  let worker: ProcessRef = { pid: process.pid, startedAt: "" };
  let children: ProcessRef[] = [];
  let cleanup = emptyCleanup();
  let fileSavedCount = 0;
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
  /**
   * What a recording's stop file asks for: `finish` (Stop and Save) or a cancel (Discard Recording, and anything else
   * it may say). `requestStop` writes the file whole under a temporary name, so an empty file is never one caught
   * half written.
   */
  const stopMode = (): "finish" | "cancel" | undefined => {
    let text: string;
    try {
      text = fs.readFileSync(stopFile, "utf8").trim();
    } catch {
      return undefined;
    }
    return text === "finish" ? "finish" : "cancel";
  };
  // A result written by someone else means the job was declared over (its worker was judged dead): stop as for a stop
  // file, so the tool does not run on unseen. Any stop of a download is a cancel, whatever the file says.
  const checkStop = () => {
    if (isLive && fs.existsSync(recoveryFile(dir, recovery + 1))) return release();
    if (fs.existsSync(resultFile) || fs.existsSync(claimedFile)) {
      if (isLive) release();
      else controller.abort();
      return;
    }
    if (!fs.existsSync(stopFile)) return;
    if (!isLive) return controller.abort();
    const mode = stopMode();
    if (mode === "finish") finisher.abort("finish");
    else if (mode === "cancel") controller.abort();
  };
  // Once the download has ended a signal has nothing left to stop, but the handler stays until result.json is
  // written: without one, SIGTERM or SIGINT would end the worker between its final state and its result. A signal to
  // the worker of a recording (a logout, or a stop that had to end a worker) saves it, unless a cancel is asked for.
  const onSignal = () => {
    if (ended) return;
    if (!isLive) return controller.abort();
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
      worker = { pid: process.pid, startedAt: (await startTime(process.pid)) ?? "" };
      writeState();
      unsubscribe = session.subscribe(onSessionChange);
      heartbeat = setInterval(() => {
        if (ended) return;
        writeState();
        void retryLookups();
      }, HEARTBEAT_MS);
      stopPoll = setInterval(checkStop, STOP_POLL_MS);
      checkStop();

      try {
        const ctx: RunnerContext = {
          session,
          signal: controller.signal,
          dir,
          onFileSaved: (count) => {
            fileSavedCount = count;
          },
          onSpawn: (pid) => {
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
          },
          onCleanupState: (state) => {
            if (ended) return;
            cleanup = state;
            writeState();
          },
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
        outcome = { ok: false, error: jobError(error) };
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

    // The tool has exited and the runner has undone what it had to: a reader running `cleanUpRun` on an older state
    // would delete a picture the runner already put back. So the last state says there is nothing left, before the
    // result.
    children = [];
    cleanup = emptyCleanup();
    writeState();

    const snapshot: DownloadSnapshot = finalSnapshot(session, spec);
    savedCount = Math.max(fileSavedCount, savedOf(spec, outcome));
    // Let go of: whoever took the recording over writes its result.
    // A later attempt marked since the last poll took the recording over as well.
    const superseded = isLive && fs.existsSync(recoveryFile(dir, recovery + 1));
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
  } finally {
    // A worker that let go does not leave its tools' groups behind.
    await releasing;
    process.off("SIGTERM", onSignal);
    process.off("SIGINT", onSignal);
    process.off("exit", onExit);
    if (releaseKill) clearTimeout(releaseKill);
  }

  // An unpublished result means the job was already reported as interrupted; a notification would contradict it.
  if (!published || !spec.notify) return;
  // A command that is watching, or only showing the job, shows the outcome itself.
  try {
    const fresh = (file: string) => {
      const age = ageMs(path.join(dir, file));
      return age !== undefined && age <= WATCH_FRESH_MS;
    };
    if (fresh(WATCH_FILE) || fresh(VIEW_FILE)) return;
    // The same words the history entry gets: a list cut short or a file followed by an error is no plain success.
    const said = describeJobOutcome(spec, { outcome, savedCount });
    // The person stopped it; they know.
    if (said.status === "cancelled") return;
    await (deps?.notify ?? systemNotify)(NOTIFY_TITLE, said.message ? `${said.title} · ${said.message}` : said.title);
  } catch {
    /* the result is written; a notification that fails changes nothing */
  }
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

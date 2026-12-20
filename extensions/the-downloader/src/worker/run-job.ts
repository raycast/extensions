import fs from "node:fs";
import path from "node:path";
import { DownloadSession, DownloadSnapshot } from "../lib/download-session.js";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JobError,
  JobResult,
  JobSpec,
  JobState,
  ProcessRef,
  RESULT_FILE,
  STATE_FILE,
  STOP_FILE,
  VIEW_FILE,
  VideoJobSpec,
  WATCH_FILE,
  ageMs,
  publishJsonExclusive,
  readJson,
  writeJsonAtomic,
} from "../lib/jobs/files.js";
import { processStartTime } from "../lib/jobs/process.js";
import { AbortError, killProcessTree } from "../lib/run.js";
import { VideoJobOutcome, describeVideoOutcome } from "../lib/video-outcome.js";
import { CleanupState, EMPTY_CLEANUP, LiveStreamError, runVideoDownload } from "../lib/ytdlp.js";
import { notify as systemNotify } from "./notify.js";

// The worker runs a video job after Raycast has closed. Nothing may assume it is alive, so what it writes to the job
// folder is its whole contract: state.json while it runs (progress, heartbeat, the tool's pid, what a stop would have
// to undo) and result.json once it is done.

export const HEARTBEAT_MS = 2000;
export const STATE_WRITE_MS = 250;
export const STOP_POLL_MS = 300;
export const WATCH_FRESH_MS = 5000;

const RESULT_ATTEMPTS = 5;
const RESULT_RETRY_MS = 200;
const NOTIFY_TITLE = "The Downloader";

/** A copy: `EMPTY_CLEANUP` is shared and its arrays must never be handed out. */
function emptyCleanup(): CleanupState {
  return {
    destinations: [...EMPTY_CLEANUP.destinations],
    mergeTargets: [...EMPTY_CLEANUP.mergeTargets],
    extras: [...EMPTY_CLEANUP.extras],
    touched: [...EMPTY_CLEANUP.touched],
    shield: EMPTY_CLEANUP.shield.map((image) => ({ ...image })),
  };
}

function jobError(error: unknown): JobError {
  const name =
    error instanceof AbortError ? "AbortError" : error instanceof LiveStreamError ? "LiveStreamError" : "Error";
  return { name, message: error instanceof Error ? error.message : String(error) };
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
 * End the tools with these pids, and what they started. Synchronous on POSIX, so it works from an `exit` listener.
 * Only for this worker's own children that have not been reaped: their pids cannot have been given to anyone else.
 */
export function endTools(pids: Iterable<number>): void {
  for (const pid of pids) {
    killProcessTree({
      pid,
      kill: (signal?: NodeJS.Signals | number) => {
        try {
          return process.kill(pid, signal);
        } catch {
          return false;
        }
      },
    });
  }
}

/** Run the job in `dir` to its end. Always leaves a result.json; never throws for a failed download. */
export async function runJob(
  dir: string,
  deps?: {
    notify?: (title: string, message: string) => Promise<void>;
    processStartTime?: (pid: number) => Promise<string | undefined>;
  },
): Promise<void> {
  const startTime = deps?.processStartTime ?? processStartTime;
  const spec = readJson<JobSpec>(path.join(dir, JOB_FILE));
  if (!spec) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  // The runners for the other kinds come later; a job this worker cannot run is not run as a video.
  if (spec.kind !== "video") throw new Error("Unsupported job kind");
  // A second worker on a finished job must neither run the download again nor overwrite its result.
  if (fs.existsSync(path.join(dir, RESULT_FILE)) || fs.existsSync(path.join(dir, CLAIMED_FILE))) return;

  let session: DownloadSession | undefined;
  const controller = new AbortController();
  const stateFile = path.join(dir, STATE_FILE);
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
      // No session means its construction failed; the result says why.
      if (!session) return;
      const state: JobState = {
        schema: 1,
        runId: spec.runId,
        worker,
        heartbeatAt: Date.now(),
        snapshot: session.getSnapshot(),
        savedCount: fileSavedCount,
        children,
        cleanup,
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
  // A result written by someone else means the job was declared over (its worker was judged dead): stop as for a stop
  // file, so the tool does not run on unseen.
  const checkStop = () => {
    if (fs.existsSync(stopFile) || fs.existsSync(resultFile) || fs.existsSync(claimedFile)) controller.abort();
  };
  // Once the download has ended a signal has nothing left to stop, but the handler stays until result.json is
  // written: without one, SIGTERM or SIGINT would end the worker between its final state and its result.
  const onSignal = () => {
    if (!ended) controller.abort();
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

  let outcome: VideoJobOutcome;
  let savedCount = 0;
  let published = false;
  try {
    try {
      session = new DownloadSession(spec.init);
      worker = { pid: process.pid, startedAt: (await startTime(process.pid)) ?? "" };
      writeState();
      unsubscribe = session.subscribe(onSessionChange);
      heartbeat = setInterval(() => {
        if (ended) return;
        writeState();
        void retryLookups();
      }, HEARTBEAT_MS);
      // Any stop file is a request to cancel, whatever it holds.
      stopPoll = setInterval(checkStop, STOP_POLL_MS);
      checkStop();

      const events = session;
      try {
        const value = await runVideoDownload(
          spec.binaryPath,
          {
            ...spec.options,
            abortSignal: controller.signal,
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
            },
            onCleanupState: (state) => {
              if (ended) return;
              cleanup = state;
              writeState();
            },
          },
          () => undefined,
          (event) => events.ytdlp(event),
        );
        outcome = { ok: true, value };
      } catch (error) {
        outcome = { ok: false, error: jobError(error) };
      } finally {
        // runVideoDownload settles once its tool has exited.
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
    const value = outcome.ok ? outcome.value : undefined;
    savedCount = Math.max(fileSavedCount, value?.files.length ?? 0, value?.filePath ? 1 : 0);
    published = await writeResult(dir, {
      schema: 1,
      runId: spec.runId,
      finishedAt: Date.now(),
      savedCount,
      outcome,
      // Still `running`: the command or the settle step ends it with the final wording.
      snapshot,
    });
  } finally {
    process.off("SIGTERM", onSignal);
    process.off("SIGINT", onSignal);
    process.off("exit", onExit);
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
    const said = describeVideoOutcome({
      outcome,
      savedCount,
      list: spec.list,
      noun: spec.noun,
      verb: spec.verb,
      folder: spec.init.folder,
    });
    // The person stopped it; they know.
    if (said.status === "cancelled") return;
    await (deps?.notify ?? systemNotify)(NOTIFY_TITLE, said.message ? `${said.title} · ${said.message}` : said.title);
  } catch {
    /* the result is written; a notification that fails changes nothing */
  }
}

/** The session's last frame; when the session never came to be, a fresh one's, and failing that the order itself. */
function finalSnapshot(session: DownloadSession | undefined, spec: VideoJobSpec): DownloadSnapshot {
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

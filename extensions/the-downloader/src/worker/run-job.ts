import fs from "node:fs";
import path from "node:path";
import { DownloadSession } from "../lib/download-session.js";
import {
  CLAIMED_FILE,
  JOB_FILE,
  JobError,
  JobResult,
  JobState,
  ProcessRef,
  RESULT_FILE,
  STATE_FILE,
  STOP_FILE,
  VideoJobSpec,
  WATCH_FILE,
  ageMs,
  readJson,
  writeJsonAtomic,
} from "../lib/jobs/files.js";
import { processStartTime, selfRef } from "../lib/jobs/process.js";
import { AbortError } from "../lib/run.js";
import { CleanupState, EMPTY_CLEANUP, LiveStreamError, runVideoDownload } from "../lib/ytdlp.js";
import { notify as systemNotify } from "./notify.js";

// The worker runs a video job after Raycast has closed. Nothing may assume it is alive, so what it writes to the job
// folder is its whole contract: state.json while it runs (progress, heartbeat, the tool's pid, what a stop would have
// to undo) and result.json once it is done.

export const HEARTBEAT_MS = 2000;
export const STATE_WRITE_MS = 500;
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

function host(url: string): string {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The result is the contract, so a failed write (a reader holding the file open on Windows) is tried again. */
async function writeResult(file: string, result: JobResult): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      writeJsonAtomic(file, result);
      return;
    } catch (error) {
      if (attempt >= RESULT_ATTEMPTS) throw error;
      await sleep(RESULT_RETRY_MS);
    }
  }
}

/** Run the job in `dir` to its end. Always leaves a result.json; never throws for a failed download. */
export async function runJob(
  dir: string,
  deps?: { notify?: (title: string, message: string) => Promise<void> },
): Promise<void> {
  const spec = readJson<VideoJobSpec>(path.join(dir, JOB_FILE));
  if (!spec) throw new Error(`No readable ${JOB_FILE} in ${dir}`);
  // A second worker on a finished job must neither run the download again nor overwrite its result.
  if (fs.existsSync(path.join(dir, RESULT_FILE)) || fs.existsSync(path.join(dir, CLAIMED_FILE))) return;

  const session = new DownloadSession(spec.init);
  const controller = new AbortController();
  const stateFile = path.join(dir, STATE_FILE);
  const stopFile = path.join(dir, STOP_FILE);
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

  const writeState = () => {
    if (stateTimer) {
      clearTimeout(stateTimer);
      stateTimer = undefined;
    }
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
    try {
      writeJsonAtomic(stateFile, state);
      lastStateWrite = Date.now();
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
  const checkStop = () => {
    if (fs.existsSync(stopFile)) controller.abort();
  };
  const onSignal = () => controller.abort();

  let outcome: JobResult["outcome"];
  try {
    worker = await selfRef();
    writeState();
    unsubscribe = session.subscribe(onSessionChange);
    heartbeat = setInterval(() => {
      if (!ended) writeState();
    }, HEARTBEAT_MS);
    // Any stop file is a request to cancel, whatever it holds.
    stopPoll = setInterval(checkStop, STOP_POLL_MS);
    process.on("SIGTERM", onSignal);
    process.on("SIGINT", onSignal);
    checkStop();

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
            void processStartTime(pid).then((startedAt) => {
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
        (event) => session.ytdlp(event),
      );
      outcome = { ok: true, value };
    } catch (error) {
      outcome = { ok: false, error: jobError(error) };
    }
  } catch (error) {
    // Anything unexpected still ends in a result, so no reader waits for a worker that is gone.
    outcome = { ok: false, error: { name: "Error", message: error instanceof Error ? error.message : String(error) } };
  } finally {
    ended = true;
    if (stateTimer) clearTimeout(stateTimer);
    stateTimer = undefined;
    if (heartbeat) clearInterval(heartbeat);
    if (stopPoll) clearInterval(stopPoll);
    process.off("SIGTERM", onSignal);
    process.off("SIGINT", onSignal);
    unsubscribe?.();
  }

  // The tool has exited and the runner has undone what it had to: a reader running `cleanUpRun` on an older state
  // would delete a picture the runner already put back. So the last state says there is nothing left, before the result.
  children = [];
  cleanup = emptyCleanup();
  writeState();

  const value = outcome.ok ? outcome.value : undefined;
  const savedCount = Math.max(fileSavedCount, value?.files.length ?? 0, value?.filePath ? 1 : 0);
  const snapshot = session.getSnapshot();
  await writeResult(path.join(dir, RESULT_FILE), {
    schema: 1,
    runId: spec.runId,
    finishedAt: Date.now(),
    savedCount,
    outcome,
    // Still `running`: the command or the settle step ends it with the final wording.
    snapshot,
  });

  if (!spec.notify || (!outcome.ok && outcome.error.name === "AbortError")) return;
  // A command that is watching shows the outcome itself.
  try {
    const watched = ageMs(path.join(dir, WATCH_FILE));
    if (watched !== undefined && watched <= WATCH_FRESH_MS) return;
    const message = value
      ? `Downloaded: ${(value.filePath && path.basename(value.filePath)) || snapshot.title || host(spec.init.url)}`
      : `Download failed: ${snapshot.title || host(spec.init.url)}`;
    await (deps?.notify ?? systemNotify)(NOTIFY_TITLE, message);
  } catch {
    /* the result is written; a notification that fails changes nothing */
  }
}

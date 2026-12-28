import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { DownloadSession } from "../lib/download-session.js";
import { runGalleryDownload } from "../lib/gallerydl.js";
import { LIVE_CAPTURE_NAME, LiveEnd, LiveOptions, LiveResult, StreamNotStartedError } from "../lib/live.js";
import { LIVE_WAIT_GIVE_UP_MS } from "../lib/limit-constants.js";
import { cleanParts, createPartsFolder, partBase, partFiles, unfinishedParts } from "../lib/live-parts.js";
import {
  FinishError,
  finishRecording,
  finishedBase,
  isFinishingTemp,
  removeFinishingTemps,
} from "../lib/live-finish.js";
import {
  AbortError,
  DEFAULT_IDLE_MS,
  MAX_TIMER_MS,
  OnSpawn,
  PausedError,
  eitherSignal,
  runWithWatchdog,
} from "../lib/run.js";
import { discardGifWork } from "../lib/jobs/files.js";
import { uniqueFilePath } from "../lib/unique-path.js";
import type {
  FileJobSpec,
  FileValue,
  GalleryJobSpec,
  GalleryValue,
  JobResult,
  JobSpec,
  JobValue,
  LiveState,
  ThumbnailJobSpec,
  ThumbnailValue,
  TranscriptJobSpec,
  TranscriptValue,
  VideoJobSpec,
  WebsiteJobSpec,
  WebsiteValue,
} from "../lib/jobs/files.js";
import { RESUME_NOTE, WebPageAnswerError, downloadDirectFile } from "../lib/direct-download.js";
import { attachLinkedFiles } from "../lib/linked-files.js";
import type { SafeFetchOptions } from "../lib/safe-fetch.js";
import { reserveWebpagePath, runMonolithSave } from "../lib/monolith.js";
import { MarkdownSaveResult, savePageAsMarkdown } from "../lib/page-markdown.js";
import { NoTranscriptError, extractTranscriptWith } from "../lib/transcript-core.js";
import { saveTranscript } from "../lib/transcript-save.js";
import {
  LOCAL_TRANSCRIPT_FORMAT,
  hasCaptions,
  localStageText,
  localTranscriptPlatform,
  transcribeLocally,
} from "../lib/local-transcript.js";
import { runtimeFor } from "../lib/js-runtime.js";
import { videoOnlySelector } from "../lib/video-format.js";
import { sanitizeVideoTitle } from "../lib/video-title.js";
import { Visitor } from "../lib/visitor.js";
import type { Video } from "../types.js";
import {
  CleanupState,
  VideoDownloadResult,
  downloadCap,
  emptyCleanup,
  isLiveStream,
  outputTemplateIn,
  runThumbnailDownload,
  runVideoDownload,
} from "../lib/ytdlp.js";

// One runner per kind of job, each the same download the commands run themselves, told where to report what the
// worker writes to the job folder: the tool it started, the files saved so far, and what a stop would have to undo.

export type RunnerContext = {
  session: DownloadSession;
  /** A stop: the download is ended and what it left is removed (for a recording, Discard Recording). */
  signal: AbortSignal;
  /**
   * Only a pausable job (see `isPausableSpec`) gets one: aborted to end the download and keep its partial files for
   * a resume. The runner then rejects with `PausedError`.
   */
  pauseSignal?: AbortSignal;
  /** The job folder: scratch space that goes away with the job. */
  dir: string;
  /** A tool was started; the function it returns is called once that tool has exited (see `OnSpawn`). */
  onSpawn: OnSpawn;
  /**
   * How many files this run saved so far, for a job that is stopped or dies, and the one just saved when the runner
   * knows its path (a video).
   */
  onFileSaved: (count: number, filePath?: string) => void;
  /**
   * A resumed job: what its paused runs saved before this run (`files` by path, as far as they were named). A list
   * with a per-run limit takes only what is left of it.
   */
  earlier?: { count: number; files: string[] };
  onCleanupState: (state: CleanupState) => void;
  /**
   * Only a live recording listens: aborted to end it and keep it, with the reason as the signal's reason
   * (`"finish"`, Stop and Save; `"stopped"`, a signal to the worker).
   */
  finishSignal?: AbortSignal;
  /**
   * The job was declared over elsewhere and its tools were ended. A live recording: whoever declared it finishes the
   * recording from what is on disk, so the runner finishes nothing and deletes nothing. A direct file, whose download
   * runs in this process with no tool to end: another worker runs the job now, and the part is that worker's.
   */
  releaseSignal?: AbortSignal;
  /** A live recording's phase and files, to be written at once (see `JobState.live`). */
  onLive?: (state: LiveState) => void;
};

/** The page savers, replaceable in tests (they need the network). */
export type RunnerDeps = {
  savePageAsMarkdown?: typeof savePageAsMarkdown;
  attachLinkedFiles?: typeof attachLinkedFiles;
  /** A direct file's lookups and the addresses it may reach: tests serve files from 127.0.0.1. */
  fileFetch?: Pick<SafeFetchOptions, "resolve" | "allowAddress">;
  /** A direct file's waits between tries and its idle time, short in tests. */
  fileTiming?: { waitsMs?: number[]; idleMs?: number };
  /** Whether this computer can transcribe locally (`localTranscriptPlatform`), for tests of other platforms. */
  localPlatform?: boolean;
  /** desertant's wall-clock limit, short in tests. */
  transcribeLimitMs?: number;
  /** The speech model download's wall-clock limit, short in tests. */
  pullLimitMs?: number;
};

/** How often a recording checks the free space where it writes. */
export const DISK_CHECK_MS = 30_000;

/**
 * Finishing writes a second copy of the recording next to it, so a recording stops while the free space still holds
 * what was recorded and this much more (ffmpeg's container overhead, a margin).
 */
export const FINISH_ROOM_FACTOR = 1.05;

/** The bytes on disk of these files (each counted once; one that is not there counts nothing). */
async function sizeOnDisk(files: string[]): Promise<number> {
  const sizes = await Promise.all(
    [...new Set(files)].map((file) =>
      fsp.stat(file).then(
        (stat) => (stat.isFile() ? stat.size : 0),
        () => 0,
      ),
    ),
  );
  return sizes.reduce((sum, size) => sum + size, 0);
}

const existing = (files: string[]) =>
  files.filter((file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });

/** Discard Recording after the tool had stopped: what it left, finished or not. */
function discard(files: string[]): void {
  for (const file of files) {
    try {
      fs.rmSync(file, { force: true });
    } catch {
      /* still locked or already gone */
    }
  }
}

/**
 * Record a live stream and finish it into the asked file. The tool is asked to finish (`finishSignal`) on Stop and
 * Save, a signal to the worker, a disk that is almost full, or a wait that has gone on too long; it ends by itself
 * at the length cap or when the stream ends. Whatever ended it, what is on disk is then finished with ffmpeg, from
 * the file yt-dlp reported or the `.part` files it left.
 *
 * Only a cancel (`signal`) deletes the recording. A finish that fails keeps every file it was finishing and fails
 * the job with a `FinishError` naming them: the job is a success only when there is one playable file. A finish
 * before anything was recorded is a cancel (there is nothing to keep); a wait that is given up is a
 * `StreamNotStartedError`.
 */
async function runLiveVideo(
  spec: VideoJobSpec,
  live: LiveOptions,
  ctx: RunnerContext,
  parts?: { folder: string; bytes: number },
): Promise<VideoDownloadResult> {
  let phase: LiveState["phase"] = live.wait ? "waiting" : "recording";
  let files: string[] = [];
  // Every file ever named as the recording's, so a cancel takes all of them, whatever the state lists by then.
  const named = new Set<string>();
  const report = () => ctx.onLive?.({ phase, leftovers: [...files] });
  // Discard Recording: every file of it goes, and the state says nothing is left to finish.
  const discardAll = (more: string[] = []) => {
    discard([...named, ...files, ...more]);
    files = [];
    report();
  };
  const enter = (next: LiveState["phase"]) => {
    if (phase === next) return;
    phase = next;
    report();
  };
  report();

  // The runner's own finishes, and the person's, into the one signal the recording listens to. The first reason
  // stands: a disk that filled up while the person pressed Stop and Save is still a full disk.
  const finish = new AbortController();
  let reason: LiveEnd | "gave-up" | undefined;
  const finishFor = (why: LiveEnd | "gave-up") => {
    if (reason) return;
    reason = why;
    finish.abort();
  };
  const onFinish = () => finishFor(ctx.finishSignal?.reason === "stopped" ? "stopped" : "finish");
  if (ctx.finishSignal?.aborted) onFinish();
  else ctx.finishSignal?.addEventListener("abort", onFinish, { once: true });

  const settings = spec.live;
  // Without a limit of its own a wait still ends: the idle watchdog is off while yt-dlp waits.
  const waitGiveUpMs = settings?.waitGiveUpMs ?? LIVE_WAIT_GIVE_UP_MS;
  let giveUp: ReturnType<typeof setTimeout> | undefined = live.wait
    ? setTimeout(() => finishFor("gave-up"), Math.min(waitGiveUpMs, MAX_TIMER_MS))
    : undefined;

  // Hours of recording can fill a disk. Finishing writes a second copy next to the recording, so the recording stops
  // and is saved while the free space still holds that copy, and never below the floor the job was given. What was
  // recorded is measured on disk, where the copy is made from.
  let diskTimer: ReturnType<typeof setInterval> | undefined;
  let checking = false;
  const checkDisk = async () => {
    if (checking || reason) return;
    checking = true;
    try {
      const recorded = await sizeOnDisk(parts ? partFiles(parts.folder, true) : files);
      const floor = Math.max(settings?.minFreeBytes ?? 0, recorded * FINISH_ROOM_FACTOR);
      if (floor <= 0) return;
      const folder = files.length > 0 ? path.dirname(files[0]) : spec.init.folder;
      const disk = await fsp.statfs(folder);
      if (disk.blocks > 0 && disk.bavail * disk.bsize < floor) finishFor("disk");
    } catch {
      /* unreadable now; the next check tries again */
    } finally {
      checking = false;
    }
  };
  const recordingStarted = () => {
    if (giveUp) clearTimeout(giveUp);
    giveUp = undefined;
    if (diskTimer) return;
    diskTimer = setInterval(() => void checkDisk(), DISK_CHECK_MS);
    void checkDisk();
  };

  let value: VideoDownloadResult;
  try {
    value = await runVideoDownload(
      spec.binaryPath,
      {
        ...spec.options,
        outputTemplate: parts ? path.join(parts.folder, ".capture", LIVE_CAPTURE_NAME) : spec.options.outputTemplate,
        abortSignal: ctx.signal,
        finishSignal: finish.signal,
        onFileSaved: ctx.onFileSaved,
        onSpawn: ctx.onSpawn,
        onCleanupState: ctx.onCleanupState,
        onRecordingFiles: (listed) => {
          files = listed;
          for (const file of listed) named.add(file);
          phase = phase === "finishing" ? phase : "recording";
          // At once, like a spawned tool: a worker killed before this write would leave a recording nobody finds.
          report();
          recordingStarted();
        },
      },
      () => undefined,
      (event) => {
        if (event.type === "waiting") enter("waiting");
        else if (event.type === "recording") {
          enter("recording");
          recordingStarted();
          if (parts) {
            const bytes = parts.bytes;
            ctx.session.ytdlp({
              ...event,
              bytes,
              bitrate: event.seconds && bytes ? Math.round((bytes * 8) / event.seconds) : undefined,
            });
            return;
          }
        } else if (event.type === "postprocess") enter("finishing");
        ctx.session.ytdlp(event);
      },
    );
  } catch (error) {
    // Nothing of it was kept (`runVideoDownload` deleted what there was): the state must not name deleted files.
    if (error instanceof AbortError && !ctx.releaseSignal?.aborted) discardAll();
    if (error instanceof AbortError && reason === "gave-up" && !ctx.signal.aborted) {
      throw new StreamNotStartedError(waitGiveUpMs);
    }
    throw error;
  } finally {
    if (giveUp) clearTimeout(giveUp);
    if (diskTimer) clearInterval(diskTimer);
    ctx.finishSignal?.removeEventListener("abort", onFinish);
  }

  const result: LiveResult = value.live ?? { endedBy: "ended", leftovers: [] };
  const inputs = value.filePath ? [value.filePath] : result.leftovers;
  // Declared over elsewhere: whoever did finishes what is on disk. Two finishes of one recording would race.
  if (ctx.releaseSignal?.aborted) return value;
  // A Discard Recording that came as the tool was closing the file.
  if (ctx.signal.aborted) {
    discardAll([...inputs, ...result.leftovers]);
    throw new AbortError();
  }
  // The finish asked for, by whom: `runVideoDownload` only knows that one was.
  const endedBy: LiveEnd = result.endedBy === "finish" && reason && reason !== "gave-up" ? reason : result.endedBy;
  if (!settings || parts) return { ...value, live: { ...result, endedBy } };

  files = inputs;
  for (const file of inputs) named.add(file);
  phase = "finishing";
  report();
  // The views show the finish from the session: yt-dlp said nothing of it, since this finish is the worker's own.
  ctx.session.ytdlp({ type: "postprocess", step: "other" });
  let filePath: string;
  try {
    ({ filePath } = await finishRecording({
      ffmpegPath: settings.finish.ffmpegPath,
      inputs,
      target: settings.finish.target,
      outputBase: finishedBase(inputs[0]),
      title: settings.finish.title,
      url: spec.options.url,
      // A release that comes while the finish is under way, or between its steps, ends it as well: a finish of
      // this recording elsewhere has begun, and two would race for the same files.
      signal: ctx.releaseSignal ? AbortSignal.any([ctx.signal, ctx.releaseSignal]) : ctx.signal,
      onSpawn: ctx.onSpawn,
    }));
  } catch (error) {
    // Let go: the files are the other finish's now, as they are (the finish removed only its temporary file).
    if (ctx.releaseSignal?.aborted && !ctx.signal.aborted) throw error;
    if (error instanceof AbortError) {
      // Discard Recording: everything of the recording goes, not only what was being finished.
      discardAll([...inputs, ...result.leftovers]);
      throw error;
    }
    const failed = error instanceof FinishError ? error : new FinishError(String(error), existing(inputs));
    files = failed.kept;
    report();
    throw failed;
  }
  // The finished file is what the state names last: a settle that finds this worker dead before its result is
  // written finds the recording saved (finishing it again returns it as it is), not lost.
  files = [filePath];
  report();
  ctx.onFileSaved(1);
  return {
    ...value,
    filePath,
    files: [filePath],
    live: { ...result, endedBy, leftovers: existing(result.leftovers) },
  };
}

/**
 * A recording whose worker died and that could not be finished: an interrupted job, with the files that hold it
 * named and left where they are.
 */
export class InterruptedRecordingError extends Error {
  kept: string[];
  constructor(message: string, kept: string[]) {
    super(message);
    this.name = "InterruptedError";
    this.kept = kept;
  }
}

/** Discard Recording after parts were saved: a cancel, with the finished videos that stay (`kept`). */
export class PartsKeptError extends AbortError {
  constructor(readonly kept: string[]) {
    super();
  }
}

/** ffmpeg's and Node's words for a disk with no room left. */
const DISK_FULL_RE = /no space left on device|ENOSPC|disk quota exceeded|EDQUOT/i;

async function runLiveParts(
  spec: VideoJobSpec,
  live: LiveOptions,
  ctx: RunnerContext,
  recovery?: string,
): Promise<VideoDownloadResult> {
  const finish = spec.live?.finish;
  if (!finish || finish.target.kind !== "video" || live.fromStart)
    throw new Error("Record video from now to save separate parts.");
  const folder = recovery ?? createPartsFolder(spec.init.folder, finish.title);
  const progress = { folder, bytes: 0 };
  let savedBytes = 0;
  let savedParts = recovery ? partFiles(folder, false).length : 0;
  if (savedParts) ctx.onFileSaved(savedParts);
  const signal = ctx.releaseSignal ? AbortSignal.any([ctx.signal, ctx.releaseSignal]) : ctx.signal;
  const report = (phase: LiveState["phase"]) => ctx.onLive?.({ phase, leftovers: [folder] });
  // Parts that could not be finished while recording: left in .capture, and tried once more at the end.
  const unfinished = new Set<string>();
  const save = async (last: boolean) => {
    const pending = partFiles(folder, true);
    if (!last) {
      progress.bytes = savedBytes + (await sizeOnDisk(pending));
      pending.pop();
    }
    for (const input of pending) {
      if (signal.aborted) throw new AbortError();
      if (!last && unfinished.has(input)) continue;
      if (!fs.statSync(input).size) continue;
      const outputBase = partBase(input);
      if (recovery) removeFinishingTemps(outputBase);
      try {
        const { filePath } = await finishRecording({
          ...finish,
          inputs: [input],
          outputBase,
          segment: true,
          url: spec.options.url,
          signal,
          onSpawn: ctx.onSpawn,
        });
        ctx.onFileSaved(++savedParts);
        savedBytes += fs.statSync(filePath).size;
      } catch (error) {
        if (!(error instanceof FinishError)) throw error;
        if (last) continue;
        // One bad part is no reason to lose the rest of the stream; a full disk is, since every next part would fail.
        if (DISK_FULL_RE.test(error.message)) throw error;
        unfinished.add(input);
      }
    }
  };
  let writing: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = new AbortController();
  let stopError: string | undefined;
  let value: VideoDownloadResult = { filePath: "", files: [], live: { endedBy: "interrupted", leftovers: [] } };
  try {
    if (!recovery) {
      timer = setInterval(() => {
        if (writing || signal.aborted || stop.signal.aborted) return;
        writing = save(false)
          .catch((error) => {
            stopError = error instanceof Error ? error.message : String(error);
            stop.abort();
          })
          .finally(() => {
            writing = undefined;
          });
      }, 1000);
      try {
        value = await runLiveVideo(
          spec,
          live,
          {
            ...ctx,
            onLive: (state) => report(state.phase),
            finishSignal: ctx.finishSignal ? AbortSignal.any([ctx.finishSignal, stop.signal]) : stop.signal,
          },
          progress,
        );
      } catch (error) {
        if (signal.aborted || (!partFiles(folder, true).length && !partFiles(folder, false).length)) throw error;
        value.live = { endedBy: "error", leftovers: [] };
        value.failure = error instanceof Error ? error.message : String(error);
      } finally {
        clearInterval(timer);
        await writing;
      }
    }
    if (signal.aborted) throw new AbortError();
    report("finishing");
    ctx.session.ytdlp({ type: "postprocess", step: "other" });
    await save(true);
    if (signal.aborted) throw new AbortError();
    const files = partFiles(folder, false);
    const leftovers = unfinishedParts(folder);
    if (!files.length) {
      if (leftovers.length) throw new FinishError("no video part could be finished", leftovers);
      if (recovery) throw new InterruptedRecordingError("No live video parts were recorded.", []);
      throw new Error("No live video parts were recorded.");
    }
    const bytes = await sizeOnDisk(files);
    if (signal.aborted) throw new AbortError();
    const seconds = value.live?.seconds ?? ctx.session.getSnapshot().live?.seconds;
    ctx.session.ytdlp({ type: "recording", bytes, seconds });
    const stoppedBy: LiveEnd | undefined =
      stopError === undefined ? undefined : DISK_FULL_RE.test(stopError) ? "disk" : "error";
    return {
      ...value,
      ...(stopError !== undefined ? { failure: stopError } : {}),
      filePath: folder,
      files,
      live: {
        endedBy: stoppedBy ?? value.live?.endedBy ?? "ended",
        seconds,
        bytes,
        leftovers,
      },
    };
  } catch (error) {
    if (signal.aborted) {
      const saved = partFiles(folder, false);
      throw saved.length ? new PartsKeptError(saved) : new AbortError();
    }
    if (error instanceof InterruptedRecordingError || error instanceof AbortError) throw error;
    const pending = error instanceof FinishError ? error.kept : unfinishedParts(folder);
    if (pending.length) {
      const failed = error instanceof FinishError ? error : new FinishError(String(error), pending);
      if (recovery) throw new InterruptedRecordingError(failed.message, pending);
      throw failed;
    }
    throw error;
  } finally {
    if (!ctx.releaseSignal?.aborted) cleanParts(folder, ctx.signal.aborted);
  }
}

/**
 * Finish a recording whose worker died, from the files its state named (`leftovers`): the existing ones, never a
 * finish's temporary file, which a finish that died left behind and which is removed first. Runs in a worker a
 * settling command started (`reconcileDeadJob`), since a finish of hours of recording can take minutes. A cancel
 * (Discard Recording) still discards; a finish that fails keeps every file and names them.
 */
export async function finishInterrupted(
  spec: VideoJobSpec,
  leftovers: string[],
  ctx: RunnerContext,
): Promise<VideoDownloadResult> {
  if (spec.options.live?.segmentSeconds && leftovers[0])
    return runLiveParts(spec, spec.options.live, ctx, leftovers[0]);
  const inputs = existing(leftovers.filter((file) => !isFinishingTemp(file)));
  ctx.onLive?.({ phase: "finishing", leftovers: inputs });
  ctx.session.ytdlp({ type: "postprocess", step: "other" });
  // Only started for a recording with files on disk and a way to finish them; this is the safety net.
  if (!spec.live || inputs.length === 0) {
    const reason = inputs.length === 0 ? "nothing of it was found on disk" : "no ffmpeg is set for it";
    throw new InterruptedRecordingError(new FinishError(reason, inputs).message, inputs);
  }
  // Let go of already (a later attempt was started): its temporary file may be the one being written now.
  if (ctx.releaseSignal?.aborted) throw new AbortError();
  const outputBase = finishedBase(inputs[0]);
  removeFinishingTemps(outputBase);
  let filePath: string;
  try {
    ({ filePath } = await finishRecording({
      ffmpegPath: spec.live.finish.ffmpegPath,
      inputs,
      target: spec.live.finish.target,
      outputBase,
      title: spec.live.finish.title,
      url: spec.options.url,
      signal: ctx.releaseSignal ? AbortSignal.any([ctx.signal, ctx.releaseSignal]) : ctx.signal,
      onSpawn: ctx.onSpawn,
    }));
  } catch (error) {
    // Let go of (a later attempt was started): the files are that attempt's now.
    if (ctx.releaseSignal?.aborted && !ctx.signal.aborted) throw error;
    if (error instanceof AbortError) {
      discard(inputs);
      ctx.onLive?.({ phase: "finishing", leftovers: [] });
      throw error;
    }
    const failed = error instanceof FinishError ? error : new FinishError(String(error), existing(inputs));
    ctx.onLive?.({ phase: "finishing", leftovers: failed.kept });
    throw new InterruptedRecordingError(failed.message, failed.kept);
  }
  ctx.onLive?.({ phase: "finishing", leftovers: [filePath] });
  ctx.onFileSaved(1);
  // How much was recorded, as the dead worker last said (its progress is this session's): the saved recording's
  // wording names its length.
  const seconds = ctx.session.getSnapshot().live?.seconds;
  return {
    filePath,
    files: [filePath],
    live: { endedBy: "interrupted", leftovers: [], ...(seconds !== undefined ? { seconds } : {}) },
  };
}

/**
 * A resumed list with a per-run limit (`--max-downloads`, which counts the videos one run saves) takes what is left of
 * the limit: the paused runs' videos are in the archive and skipped, so the full limit again would save that many
 * more, past what was asked and past what the YouTube hour reserved. A picked list and a list's first N videos name
 * the same videos in every run, and need nothing. Undefined: the limit is used up, and nothing is to run.
 */
function resumedOptions(spec: VideoJobSpec, ctx: RunnerContext): VideoJobSpec["options"] | undefined {
  const cap = downloadCap(spec.options);
  const earlier = ctx.earlier?.count ?? 0;
  if (cap === undefined || earlier <= 0) return spec.options;
  const left = cap - earlier;
  if (left <= 0) return undefined;
  return { ...spec.options, playlist: { ...spec.options.playlist, maxItems: left } };
}

async function gifSource(spec: VideoJobSpec, ctx: RunnerContext, work: string): Promise<string> {
  if (ctx.releaseSignal?.aborted || ctx.signal.aborted) throw new AbortError();
  const ready = path.join(work, "ready");
  if (fs.existsSync(ready)) {
    const [saved] = fs.readdirSync(ready);
    if (saved && fs.lstatSync(path.join(ready, saved), { throwIfNoEntry: false })?.isFile())
      return path.join(ready, saved);
  }
  const source = path.join(work, "source");
  const { options } = spec;
  fs.mkdirSync(source, { recursive: true });
  const result = await runVideoDownload(
    spec.binaryPath,
    {
      ...options,
      outputTemplate: outputTemplateIn(source, path.basename(options.outputTemplate)),
      format: `${videoOnlySelector("480")}#mkv`,
      playlist: { items: [1] },
      useConfig: false,
      embedMetadata: false,
      abortSignal: ctx.signal,
      pauseSignal: eitherSignal(ctx.pauseSignal, ctx.releaseSignal),
      onSpawn: ctx.onSpawn,
    },
    () => undefined,
    (event) => ctx.session.ytdlp(event),
  );
  if (ctx.releaseSignal?.aborted) throw new AbortError();
  if (result.failure) throw new Error(result.failure);
  const input = result.filePath;
  if (!input || path.dirname(input) !== source || !fs.lstatSync(input, { throwIfNoEntry: false })?.isFile()) {
    throw new Error("No video was saved to convert to GIF.");
  }
  fs.mkdirSync(ready, { recursive: true });
  const saved = path.join(ready, path.basename(input));
  fs.renameSync(input, saved);
  return saved;
}

async function runGif(spec: VideoJobSpec, ctx: RunnerContext): Promise<VideoDownloadResult> {
  const work = path.join(ctx.dir, "gif");
  const output = path.join(work, "animation.gif");
  const { options } = spec;
  let paused = false;
  try {
    const input = await gifSource(spec, ctx, work);
    if (!ctx.earlier?.count) ctx.onFileSaved(1);
    ctx.session.ytdlp({ type: "postprocess", step: "other" });
    const converted = await runWithWatchdog(
      options.ffmpegPath,
      [
        "-nostdin",
        "-y",
        "-loglevel",
        "error",
        "-nostats",
        "-progress",
        "pipe:1",
        "-i",
        input,
        "-an",
        "-vf",
        "fps=10,scale='min(480,iw)':'min(480,ih)':force_original_aspect_ratio=decrease:flags=lanczos," +
          "split[frames][colors];[colors]palettegen=stats_mode=single[palette];[frames][palette]paletteuse=new=1",
        "-loop",
        "0",
        output,
      ],
      {
        idleMs: options.idleMs ?? DEFAULT_IDLE_MS,
        abortSignal: eitherSignal(ctx.signal, ctx.pauseSignal, ctx.releaseSignal),
        onSpawn: ctx.onSpawn,
      },
    );
    if (ctx.signal.aborted || ctx.releaseSignal?.aborted) throw new AbortError();
    if (ctx.pauseSignal?.aborted) throw new PausedError();
    if (converted.code !== 0 || !fs.statSync(output, { throwIfNoEntry: false })?.size) {
      const reason = converted.stderr
        .replaceAll(work + path.sep, "")
        .trim()
        .slice(-400);
      throw new Error(`ffmpeg could not create the GIF.${reason ? ` ${reason}` : ""}`);
    }
    const filePath = uniqueFilePath(spec.init.folder, path.parse(input).name, "gif");
    fs.copyFileSync(output, filePath, fs.constants.COPYFILE_EXCL);
    ctx.session.converted(fs.statSync(filePath).size);
    return { filePath, files: [filePath] };
  } catch (error) {
    if (ctx.releaseSignal?.aborted) throw new AbortError();
    if (
      !ctx.signal.aborted &&
      (error instanceof PausedError || (error instanceof AbortError && ctx.pauseSignal?.aborted))
    ) {
      paused = true;
      throw new PausedError();
    }
    throw error;
  } finally {
    if (!paused && !ctx.releaseSignal?.aborted) discardGifWork(ctx.dir);
  }
}

function runVideo(spec: VideoJobSpec, ctx: RunnerContext): Promise<VideoDownloadResult> {
  if (spec.options.live?.segmentSeconds) return runLiveParts(spec, spec.options.live, ctx);
  if (spec.options.live) return runLiveVideo(spec, spec.options.live, ctx);
  if (spec.gif) return runGif(spec, ctx);
  const options = resumedOptions(spec, ctx);
  if (!options) {
    // The paused runs saved the whole limit (the pause came as the tool was leaving): the list is done as a run that
    // reached its limit is, with the files they saved, and the next videos are for another download. A job that is
    // no list (a batch's one video, capped at one so that a link to a list takes one) is a plain download of its file:
    // there is no "next ones" to speak of.
    const files = [...(ctx.earlier?.files ?? [])];
    const value = { filePath: files.at(-1) ?? "", files };
    return Promise.resolve(spec.list ? { ...value, more: true } : value);
  }
  return runVideoDownload(
    spec.binaryPath,
    {
      ...options,
      abortSignal: ctx.signal,
      pauseSignal: ctx.pauseSignal,
      onFileSaved: ctx.onFileSaved,
      onSpawn: ctx.onSpawn,
      onCleanupState: ctx.onCleanupState,
    },
    () => undefined,
    (event) => ctx.session.ytdlp(event),
  );
}

// A stop leaves the files gallery-dl saved, as it does in the commands: each is a whole file the next run skips. So
// does a pause, which is why a resumed gallery goes on where it was.
async function runGallery(spec: GalleryJobSpec, ctx: RunnerContext): Promise<GalleryValue> {
  const { files } = await runGalleryDownload(
    spec.binaryPath,
    { ...spec.options, abortSignal: ctx.signal, pauseSignal: ctx.pauseSignal, onSpawn: ctx.onSpawn },
    (progress) => {
      ctx.session.count(progress.files);
      ctx.onFileSaved(progress.files);
    },
  );
  return { files };
}

async function runWebsite(spec: WebsiteJobSpec, ctx: RunnerContext, deps?: RunnerDeps): Promise<WebsiteValue> {
  const { session, signal } = ctx;
  session.working();
  // Every file this save has made so far, so a worker that dies leaves a list of what to take back. The savers take
  // back their own files on a stop, and the worker clears the list once the runner has settled.
  const made: string[] = [];
  const report = () => ctx.onCleanupState({ ...emptyCleanup(), extras: [...made] });
  // The savers call this where a thrown error counts as a failed save; a state that could not be written must not
  // undo a saved file.
  const onWritten = (file: string) => {
    try {
      made.push(file);
      report();
    } catch {
      /* the next file or the heartbeat writes the state again */
    }
  };

  const visitor = spec.visitor && new Visitor(spec.visitor, ctx.onSpawn);
  let saved: Pick<MarkdownSaveResult, "filePath" | "assets"> & Partial<MarkdownSaveResult>;
  if (spec.save.mode === "html") {
    const outputPath = reserveWebpagePath(spec.folder, spec.url);
    made.push(outputPath);
    report();
    saved = await runMonolithSave(spec.save.binaryPath, {
      url: spec.url,
      outputPath,
      noJavaScript: spec.save.noJavaScript,
      idleMs: spec.save.idleMs,
      abortSignal: signal,
      onSpawn: ctx.onSpawn,
      visitor,
      workDir: ctx.dir,
    });
  } else {
    saved = await (deps?.savePageAsMarkdown ?? savePageAsMarkdown)(spec.url, spec.folder, {
      signal,
      localImages: spec.save.localImages,
      visitor,
      onWritten,
    });
  }

  const linked = spec.linked
    ? await (deps?.attachLinkedFiles ?? attachLinkedFiles)(
        { filePath: saved.filePath, markdown: spec.save.mode === "markdown", assets: saved.assets },
        spec.linked.files,
        {
          signal,
          visitor,
          pageUrl: spec.url,
          onWritten,
          onProgress: ({ index, total, name }) => session.working(`Linked file ${index} of ${total}: ${name}`),
        },
      )
    : undefined;
  return { filePath: saved.filePath, title: saved.title, images: saved.images, archive: saved.archive, linked };
}

async function runThumbnail(spec: ThumbnailJobSpec, ctx: RunnerContext): Promise<ThumbnailValue> {
  ctx.session.working();
  const { filePath } = await runThumbnailDownload(spec.binaryPath, {
    ...spec.options,
    abortSignal: ctx.signal,
    onSpawn: ctx.onSpawn,
  });
  return { filePath };
}

async function runTranscript(spec: TranscriptJobSpec, ctx: RunnerContext, deps?: RunnerDeps): Promise<TranscriptValue> {
  // A job that may go on to the audio says each step; a caption transcript shows as it always did.
  ctx.session.working(spec.local ? "Reading the captions" : undefined);
  // The login the video was read with: its audio needs the same.
  let { cookiesFromBrowser } = spec;
  // The captions are fetched into the job folder, so nothing is left in a shared folder if the worker dies.
  try {
    const { transcript, title } = await extractTranscriptWith(
      { ...spec.tools, scratchRoot: ctx.dir },
      spec.url,
      spec.language,
      {
        signal: ctx.signal,
        cookiesFromBrowser,
        loginIfRefused: spec.loginIfRefused,
        onLogin: (login) => (cookiesFromBrowser = login),
        onSpawn: ctx.onSpawn,
      },
    );
    return { filePath: saveTranscript(spec.folder, title, transcript), title };
  } catch (error) {
    // Only a video with no captions at all (judged as the form judges it: a past stream's live-chat replay, which
    // the caption path counts as a listed track and answers with reason `language`, is none), and only for an order
    // that asked for it on a computer that can: real captions in another language keep their message, and a caption
    // download that failed (often the site refusing) is never answered with another download from the same site.
    if (
      !spec.local ||
      !(deps?.localPlatform ?? localTranscriptPlatform()) ||
      ctx.signal.aborted ||
      !(error instanceof NoTranscriptError) ||
      error.reason === "failed" ||
      hasCaptions(error.video) ||
      isLiveStream(error.video)
    ) {
      throw error;
    }
    return runLocalTranscript({ ...spec, cookiesFromBrowser }, spec.local, error.video, ctx, deps);
  }
}

/** A video without captions, transcribed on this computer from its audio (see `transcribeLocally`). */
async function runLocalTranscript(
  spec: TranscriptJobSpec,
  local: NonNullable<TranscriptJobSpec["local"]>,
  video: Video,
  ctx: RunnerContext,
  deps?: RunnerDeps,
): Promise<TranscriptValue> {
  const { session } = ctx;
  const text = await transcribeLocally(
    {
      ytdlPath: spec.tools.ytdlPath,
      ffmpegPath: spec.tools.ffmpegPath,
      // As the caption path resolved it: there for YouTube, which has refused already without it.
      denoPath: runtimeFor(spec.url, spec.tools.denoPath),
      forceIpv4: spec.tools.forceIpv4,
      idleMs: spec.tools.idleMs,
      // No useConfig: the audio run always ignores yt-dlp's configuration file (see `buildLocalAudioArgs`).
      desertantPath: local.desertantPath,
      whisperRoot: local.whisperRoot,
    },
    {
      url: spec.url,
      video,
      workDir: path.join(ctx.dir, "local-transcript"),
      maxSeconds: local.maxSeconds,
      cookiesFromBrowser: spec.cookiesFromBrowser,
      loginIfRefused: spec.loginIfRefused,
      signal: ctx.signal,
      onSpawn: ctx.onSpawn,
      onStage: (stage, modelReady, progress) =>
        session.working(localStageText(stage, modelReady, local.whisperRoot ? "whisper" : "desertant", progress)),
      onAudioEvent: (event) => session.ytdlp(event),
      // A worker that dies leaves these for the settle step to remove (`cleanUpRun`).
      onFiles: (destinations, extras) => ctx.onCleanupState({ ...emptyCleanup(), destinations, extras }),
      transcribeLimitMs: deps?.transcribeLimitMs,
      pullLimitMs: deps?.pullLimitMs,
    },
  );
  const title = sanitizeVideoTitle(video.title);
  // The history row says how it was made.
  session.become("transcript", { format: LOCAL_TRANSCRIPT_FORMAT });
  return { filePath: saveTranscript(spec.folder, title, text), title, local: true };
}

/** How often a direct file's speed is measured, from the bytes that arrived since. */
const SPEED_WINDOW_MS = 500;

/**
 * A link straight to a file. Its part is reported as soon as it exists (a stop of a paused job and a dead worker's
 * settle remove it) and reported gone once the file has its name. A connection that stays lost ends the run as a
 * pause of its own (`PausedError("interrupted")`), with the part kept for a resume.
 */
async function runFile(spec: FileJobSpec, ctx: RunnerContext, deps?: RunnerDeps): Promise<FileValue> {
  try {
    return await downloadFile(spec, ctx, deps);
  } catch (error) {
    if (!(error instanceof WebPageAnswerError) || !spec.page || ctx.signal.aborted) throw error;
    return savePageInstead(spec, spec.page, ctx, deps);
  }
}

/** The words for a tool that a download needs and that is not installed, as Fast Download says them. */
export function missingToolMessage(tool: string): string {
  return `${tool} is not installed. Open The Downloader to install it, then download again.`;
}

/**
 * A file link that answered with a web page, saved as the page it is (see `FileJobSpec.page`). The download left
 * nothing behind; the page save reports its files through `extras` and takes them back on a stop, as a webpage job's.
 */
async function savePageInstead(
  spec: FileJobSpec,
  page: NonNullable<FileJobSpec["page"]>,
  ctx: RunnerContext,
  deps?: RunnerDeps,
): Promise<FileValue> {
  // No tool was asked for up front for a file link: a save that needs one that is missing fails in the usual words.
  if (page.save.mode === "html" && !fs.existsSync(page.save.binaryPath))
    throw new Error(missingToolMessage("monolith"));
  ctx.session.become("website", { folder: page.folder, format: page.format });
  const value = await runWebsite(
    {
      ...spec,
      kind: "website",
      url: spec.url,
      folder: page.folder,
      save: page.save,
      linked: page.linked,
      titles: page.titles,
    },
    ctx,
    deps,
  );
  const bytes = (await fsp.stat(value.filePath).catch(() => undefined))?.size ?? 0;
  return { filePath: value.filePath, bytes, page: value };
}

async function downloadFile(spec: FileJobSpec, ctx: RunnerContext, deps?: RunnerDeps): Promise<FileValue> {
  const { session } = ctx;
  let windowAt = Date.now();
  let windowBytes: number | undefined;
  let speed: number | undefined;
  const { filePath, bytes } = await downloadDirectFile({
    url: spec.url,
    folder: spec.folder,
    noteFile: path.join(ctx.dir, RESUME_NOTE),
    signal: ctx.signal,
    pauseSignal: ctx.pauseSignal,
    releaseSignal: ctx.releaseSignal,
    fetch: deps?.fileFetch,
    timing: deps?.fileTiming,
    visitor: spec.visitor && new Visitor(spec.visitor, ctx.onSpawn),
    politeWaitMs: spec.politeWaitMs,
    onPart: (part) => ctx.onCleanupState({ ...emptyCleanup(), parts: part ? [part] : [] }),
    onName: (name) => session.retitle(name),
    onProgress: ({ bytes, total }) => {
      const now = Date.now();
      // Measured from this run's first bytes: a resumed part's bytes did not arrive at any speed.
      if (windowBytes === undefined) {
        windowBytes = bytes;
        windowAt = now;
      } else if (now - windowAt >= SPEED_WINDOW_MS) {
        speed = ((bytes - windowBytes) * 1000) / (now - windowAt);
        windowBytes = bytes;
        windowAt = now;
      }
      const percent = total ? Math.min(100, (bytes / total) * 100) : undefined;
      session.ytdlp({ type: "progress", progress: { downloadedBytes: bytes, totalBytes: total, percent, speed } });
    },
  });
  ctx.onFileSaved(1, filePath);
  return { filePath, bytes };
}

/** Run the job's download; resolves with what its kind saved, rejects as the download does. */
export function runSpec(spec: JobSpec, ctx: RunnerContext, deps?: RunnerDeps): Promise<JobValue> {
  switch (spec.kind) {
    case "video":
      return runVideo(spec, ctx);
    case "gallery":
      return runGallery(spec, ctx);
    case "website":
      return runWebsite(spec, ctx, deps);
    case "thumbnail":
      return runThumbnail(spec, ctx);
    case "transcript":
      return runTranscript(spec, ctx, deps);
    case "file":
      return runFile(spec, ctx, deps);
  }
}

/** The files a finished or failed job saved, from what it returned or threw. */
export function savedOf(spec: JobSpec, outcome: JobResult["outcome"]): number {
  // The spec's kind says what the value is: the worker wrote the value its kind's runner returned.
  if (spec.kind === "gallery") return outcome.ok ? (outcome.value as GalleryValue).files : (outcome.error.files ?? 0);
  if (!outcome.ok) return 0;
  if (spec.kind === "video") {
    const value = outcome.value as VideoDownloadResult;
    return Math.max(value.files.length, value.filePath ? 1 : 0);
  }
  return (outcome.value as { filePath?: string }).filePath ? 1 : 0;
}

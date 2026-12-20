import { DownloadSession } from "../lib/download-session.js";
import { runGalleryDownload } from "../lib/gallerydl.js";
import type {
  GalleryJobSpec,
  GalleryValue,
  JobResult,
  JobSpec,
  JobValue,
  ThumbnailJobSpec,
  ThumbnailValue,
  TranscriptJobSpec,
  TranscriptValue,
  VideoJobSpec,
  WebsiteJobSpec,
  WebsiteValue,
} from "../lib/jobs/files.js";
import { attachLinkedFiles } from "../lib/linked-files.js";
import { reserveWebpagePath, runMonolithSave } from "../lib/monolith.js";
import { MarkdownSaveResult, savePageAsMarkdown } from "../lib/page-markdown.js";
import { extractTranscriptWith } from "../lib/transcript-core.js";
import { saveTranscript } from "../lib/transcript-save.js";
import {
  CleanupState,
  EMPTY_CLEANUP,
  VideoDownloadResult,
  runThumbnailDownload,
  runVideoDownload,
} from "../lib/ytdlp.js";

// One runner per kind of job, each the same download the commands run themselves, told where to report what the
// worker writes to the job folder: the tool it started, the files saved so far, and what a stop would have to undo.

export type RunnerContext = {
  session: DownloadSession;
  signal: AbortSignal;
  /** The job folder: scratch space that goes away with the job. */
  dir: string;
  onSpawn: (pid: number) => void;
  /** How many files are saved so far, for a job that is stopped or dies. */
  onFileSaved: (count: number) => void;
  onCleanupState: (state: CleanupState) => void;
};

/** The page savers, replaceable in tests (they need the network). */
export type RunnerDeps = {
  savePageAsMarkdown?: typeof savePageAsMarkdown;
  attachLinkedFiles?: typeof attachLinkedFiles;
};

/** A copy: `EMPTY_CLEANUP` is shared and its arrays must never be handed out. */
export function emptyCleanup(): CleanupState {
  return {
    destinations: [...EMPTY_CLEANUP.destinations],
    mergeTargets: [...EMPTY_CLEANUP.mergeTargets],
    extras: [...EMPTY_CLEANUP.extras],
    touched: [...EMPTY_CLEANUP.touched],
    shield: EMPTY_CLEANUP.shield.map((image) => ({ ...image })),
  };
}

function runVideo(spec: VideoJobSpec, ctx: RunnerContext): Promise<VideoDownloadResult> {
  return runVideoDownload(
    spec.binaryPath,
    {
      ...spec.options,
      abortSignal: ctx.signal,
      onFileSaved: ctx.onFileSaved,
      onSpawn: ctx.onSpawn,
      onCleanupState: ctx.onCleanupState,
    },
    () => undefined,
    (event) => ctx.session.ytdlp(event),
  );
}

// A stop leaves the files gallery-dl saved, as it does in the commands: each is a whole file the next run skips.
async function runGallery(spec: GalleryJobSpec, ctx: RunnerContext): Promise<GalleryValue> {
  const { files } = await runGalleryDownload(
    spec.binaryPath,
    { ...spec.options, abortSignal: ctx.signal, onSpawn: ctx.onSpawn },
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
  // The savers call this inside the `try` that treats a thrown error as a failed save; a state that could not be
  // written must not undo a saved file.
  const onWritten = (file: string) => {
    try {
      made.push(file);
      report();
    } catch {
      /* the next file or the heartbeat writes the state again */
    }
  };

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
    });
  } else {
    saved = await (deps?.savePageAsMarkdown ?? savePageAsMarkdown)(spec.url, spec.folder, {
      signal,
      localImages: spec.save.localImages,
      onWritten,
    });
  }

  const linked = spec.linked
    ? await (deps?.attachLinkedFiles ?? attachLinkedFiles)(
        { filePath: saved.filePath, markdown: spec.save.mode === "markdown", assets: saved.assets },
        spec.linked.files,
        {
          signal,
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

async function runTranscript(spec: TranscriptJobSpec, ctx: RunnerContext): Promise<TranscriptValue> {
  ctx.session.working();
  // The captions are fetched into the job folder, so nothing is left in a shared folder if the worker dies.
  const { transcript, title } = await extractTranscriptWith(
    { ...spec.tools, scratchRoot: ctx.dir },
    spec.url,
    spec.language,
    { signal: ctx.signal, cookiesFromBrowser: spec.cookiesFromBrowser, onSpawn: ctx.onSpawn },
  );
  return { filePath: saveTranscript(spec.folder, title, transcript), title };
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
      return runTranscript(spec, ctx);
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

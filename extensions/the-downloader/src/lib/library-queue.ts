import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Clip } from "./clip.js";
import { isYouTube } from "./detect.js";
import type { DownloadKind } from "./download-session.js";
import { STALE_MS, withFileLock } from "./file-lock.js";
import { describeJobOutcome } from "./job-outcome.js";
import type { JobResult, JobSpec, TranscriptValue, WebsiteValue } from "./jobs/files.js";
import { ageMs, readJson, writeJsonAtomic } from "./jobs/files.js";
import { LibraryItem, libraryId, readItem, removeItem, saveItem } from "./library.js";
import { FileText, ReadContext, isReadable } from "./library-text.js";
import type { LocalOrder } from "./local-transcript.js";
import { AbortError } from "./run.js";
import { sponsorCategories } from "./sponsorblock.js";
import { workerEnv } from "./worker-file.js";
import type { VideoDownloadResult } from "./ytdlp.js";

// What waits to be read into the library, and who reads it: a process of its own, started by whoever adds something,
// that takes one file after another and leaves when none is left. It works on after Raycast is closed, one at a time
// and with a low priority, and what it was at when the computer went off is read again. Worker-safe: no Raycast here.

/** What reading needs, written by the commands from the preferences for the processes that have none. */
export type LibrarySettings = {
  schema: 1;
  /** Library: Make Downloads Searchable. */
  on: boolean;
  worker: { path: string; execPath?: string };
  tools: {
    ytdlPath: string;
    ffmpegPath: string;
    ffprobePath: string;
    denoPath: string;
    forceIpv4: boolean;
    idleMs: number;
    useConfig?: boolean;
  };
  /** The speech recognition on this computer; undefined when it isn't to be used. */
  local?: LocalOrder;
};

export type LibraryOrder = Pick<LibraryItem, "filePath" | "kind"> &
  Partial<
    Pick<LibraryItem, "title" | "url" | "uploader" | "thumbnail" | "duration" | "clip" | "cut" | "sponsorsCut" | "at">
  >;
type WaitingOrder = LibraryOrder & { schema: 1; at: number; addedAt: number };
/** What the reader is at, and how many readers have been at it: one that is ended from outside leaves it behind. */
type Attempt = { schema: 1; id: string; addedAt: number; tries: number };

const settingsFile = (root: string) => path.join(root, "settings.json");
const stateFile = (root: string) => path.join(root, "state.json");
const queueDir = (root: string) => path.join(root, "queue");
const orderFile = (root: string, id: string) => path.join(queueDir(root), `${id}.json`);
const attemptFile = (root: string) => path.join(root, "reading.json");

export function readLibrarySettings(root: string): LibrarySettings | undefined {
  return readJson<LibrarySettings>(settingsFile(root));
}

export function writeLibrarySettings(root: string, settings: LibrarySettings): void {
  if (JSON.stringify(readLibrarySettings(root)) === JSON.stringify(settings)) return;
  // Never made only to say that it is off.
  if (!settings.on && !fs.existsSync(root)) return;
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  writeJsonAtomic(settingsFile(root), settings);
}

/** A YouTube video's own link, from the id its file name ends with ("Title (jNQXAC9IVRw).mp4"). */
function linkFromName(listUrl: string, filePath: string): { url: string; title: string } | undefined {
  if (!isYouTube(listUrl)) return undefined;
  const match = /^(.*\S)\s*[([]([\w-]{11})[)\]]$/.exec(path.basename(filePath, path.extname(filePath)));
  return match ? { url: `https://www.youtube.com/watch?v=${match[2]}`, title: match[1] } : undefined;
}

/** How long a clip of a video of `duration` seconds is; undefined when that depends on a length nobody knows. */
function clipLength(clip: Clip, duration?: number): number | undefined {
  const end = Math.min(clip.end ?? Infinity, duration ?? Infinity);
  return Number.isFinite(end) ? Math.max(0, Math.round(end - (clip.start ?? 0))) : undefined;
}

const LIBRARY_KINDS: DownloadKind[] = ["video", "audio", "website", "transcript", "file"];

/** The files a finished job saved that have words in them. */
export function ordersOf(
  spec: JobSpec,
  result: Pick<JobResult, "outcome" | "snapshot" | "savedCount" | "finishedAt">,
): LibraryOrder[] {
  const { outcome, snapshot, finishedAt: at } = result;
  if (!outcome.ok || !LIBRARY_KINDS.includes(snapshot.kind)) return [];
  const { kind } = snapshot;
  const { clip, sponsorCut } = spec.kind === "video" ? spec.options : {};
  // A clip keeps its sponsors (see `buildVideoDownloadArgs`).
  const part = clip ? { clip } : sponsorCategories(sponsorCut).length > 0 ? { sponsorsCut: true as const } : {};
  if (spec.kind === "video") {
    const { files } = outcome.value as VideoDownloadResult;
    if (files.length > 1) {
      return files
        .filter(isReadable)
        .map((filePath) => ({ filePath, kind, at, ...linkFromName(spec.init.url, filePath), ...part }));
    }
  }
  const { filePath, status } = describeJobOutcome(spec, result);
  if (status !== "done" || !filePath || !isReadable(filePath)) return [];
  const { title = (outcome.value as Partial<WebsiteValue & TranscriptValue>).title, meta, url } = snapshot;
  const duration = clip ? clipLength(clip, meta?.duration) : meta?.duration;
  return [
    {
      filePath,
      kind,
      at,
      url,
      ...(title ? { title } : {}),
      ...(meta?.uploader ? { uploader: meta.uploader } : {}),
      ...(meta?.thumbnail ? { thumbnail: meta.thumbnail } : {}),
      ...(duration ? { duration } : {}),
      ...part,
    },
  ];
}

/**
 * Have files read into the library, when it is on. `skipKnown`: not the ones that are in it already. How many were
 * added; the reader is still to be started (`startReader`).
 */
export function offerFiles(root: string, orders: LibraryOrder[], o: { skipKnown?: boolean } = {}): number {
  if (!readLibrarySettings(root)?.on) return 0;
  const added = new Set<string>();
  for (const order of orders) {
    const id = libraryId(order.filePath);
    if (added.has(id) || (o.skipKnown && (readItem(root, id) || fs.existsSync(orderFile(root, id))))) continue;
    if (!fs.statSync(order.filePath, { throwIfNoEntry: false })?.isFile()) continue;
    fs.mkdirSync(queueDir(root), { recursive: true, mode: 0o700 });
    const now = Date.now();
    writeJsonAtomic(orderFile(root, id), {
      schema: 1,
      ...order,
      at: order.at ?? now,
      addedAt: now + added.size / 1_000,
    } satisfies WaitingOrder);
    added.add(id);
  }
  return added.size;
}

function waitingIds(root: string): string[] {
  try {
    return fs
      .readdirSync(queueDir(root))
      .filter((name) => /^[0-9a-f]{24}\.json$/.test(name))
      .map((name) => name.slice(0, 24));
  } catch {
    return [];
  }
}

/** What waits to be read, in order. Reads every order: a look for the start of a round, not for each file. */
export function waiting(root: string): (LibraryOrder & { id: string })[] {
  return waitingIds(root)
    .map((id) => ({ id, order: readJson<WaitingOrder>(orderFile(root, id)) }))
    .flatMap(({ id, order }) => (order ? [{ ...order, id }] : []))
    .sort((a, b) => a.addedAt - b.addedAt);
}

/** How many wait, the one that is being read included. */
export const waitingCount = (root: string) => waitingIds(root).length;

/** Leave out everything that still waits, and what is being read. */
export function clearWaiting(root: string): void {
  fs.rmSync(queueDir(root), { recursive: true, force: true });
}

/** Forget a file: its text, and that it was to be read. A reader that is at it notices, and saves nothing. */
export function forget(root: string, id: string): void {
  fs.rmSync(orderFile(root, id), { force: true });
  removeItem(root, id);
}

export type LibraryState = { title: string; stage: string; percent?: number };

const BEAT_MS = 3_000;
/** How often at most a step says how far it is. */
const TELL_MS = 500;

/** What is being read now; undefined when nothing is. */
export function libraryState(root: string): LibraryState | undefined {
  const age = ageMs(stateFile(root));
  if (age === undefined || age > 5 * BEAT_MS) return undefined;
  return readJson<LibraryState & { schema: 1 }>(stateFile(root));
}

/** Start the process that reads what waits. One that finds another at it leaves again. */
export function startReader(root: string): void {
  const worker = readLibrarySettings(root)?.worker;
  if (!worker) return;
  const child = spawn(worker.execPath ?? process.execPath, [worker.path, "library", root], {
    detached: true,
    env: workerEnv(),
    stdio: "ignore",
    windowsHide: true,
  });
  child.once("error", () => undefined);
  child.unref();
}

/** Something waits and nobody reads it (the computer was turned off, say). */
export function readerNeeded(root: string): boolean {
  return !!readLibrarySettings(root)?.on && waitingCount(root) > 0 && !libraryState(root);
}

export type ReadDeps = {
  textOf: (order: LibraryOrder, o: ReadContext, settings: LibrarySettings) => Promise<FileText>;
  signal?: AbortSignal;
  onSpawn?: ReadContext["onSpawn"];
};

/** A file that ended the reader this many times isn't tried again. */
const MAX_TRIES = 3;

const nameOf = (order: LibraryOrder) =>
  order.title?.trim() || path.basename(order.filePath, path.extname(order.filePath));

/** Read what waits until nothing does; how many were read. 0 as well when another process is at it. */
export async function readQueue(root: string, deps: ReadDeps): Promise<number> {
  const signal = deps.signal ?? new AbortController().signal;
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  const giveUpAt = Date.now() + STALE_MS + 10_000;
  for (;;) {
    // A moment's wait: the one that is just leaving may have looked before this file was added.
    const read = await withFileLock(path.join(root, "reader.lock"), { waitMs: 5_000, signal }, () =>
      readAll(root, { ...deps, signal }),
    );
    if (read !== undefined) return read;
    // One that is at it says so every few seconds. One that was ended from outside doesn't, and its lock can be taken
    // once it is old enough: without this wait nobody would go on until the next command is opened.
    const told = ageMs(stateFile(root));
    if ((told !== undefined && told < 2 * BEAT_MS) || waitingCount(root) === 0 || Date.now() > giveUpAt) return 0;
  }
}

async function readAll(root: string, deps: ReadDeps & { signal: AbortSignal }): Promise<number> {
  let count = 0;
  try {
    for (;;) {
      // In rounds: thousands may wait, and what is added meanwhile comes after them anyway.
      const round = waiting(root);
      if (round.length === 0) {
        // An order that can't be read would be waited for forever.
        for (const id of waitingIds(root)) {
          if (!readJson<WaitingOrder>(orderFile(root, id))) fs.rmSync(orderFile(root, id), { force: true });
        }
        return count;
      }
      for (const { id } of round) {
        const settings = readLibrarySettings(root);
        if (!settings?.on || deps.signal.aborted) return count;
        // As it is now: it may have been taken out, or asked for again, since the round began.
        const order = readJson<WaitingOrder>(orderFile(root, id));
        if (order && (await readOne(root, id, order, settings, deps))) count++;
      }
    }
  } finally {
    fs.rmSync(stateFile(root), { force: true });
  }
}

async function readOne(
  root: string,
  id: string,
  order: WaitingOrder,
  settings: LibrarySettings,
  deps: ReadDeps & { signal: AbortSignal },
): Promise<boolean> {
  const wanted = () => fs.existsSync(orderFile(root, id));
  /** Only the order that was carried out: the same file may have been asked for again since. */
  const done = () => {
    if (readJson<WaitingOrder>(orderFile(root, id))?.addedAt === order.addedAt) {
      fs.rmSync(orderFile(root, id), { force: true });
    }
  };
  if (!fs.existsSync(order.filePath)) {
    done();
    return false;
  }
  const { addedAt } = order;
  const before = readJson<Attempt>(attemptFile(root));
  const tries = (before?.id === id && before.addedAt === addedAt ? before.tries : 0) + 1;
  writeJsonAtomic(attemptFile(root), { schema: 1, id, addedAt, tries } satisfies Attempt);
  const settled = () => fs.rmSync(attemptFile(root), { force: true });

  const title = nameOf(order);
  const state: LibraryState = { title, stage: "Reading" };
  let told = { at: 0, stage: "" };
  const tell = () => {
    if (state.stage === told.stage && Date.now() - told.at < TELL_MS) return;
    told = { at: Date.now(), stage: state.stage };
    try {
      writeJsonAtomic(stateFile(root), { schema: 1, ...state });
    } catch {
      /* only the view's line depends on it */
    }
  };
  tell();
  const gone = new AbortController();
  const signal = AbortSignal.any([deps.signal, gone.signal]);
  const beat = setInterval(() => {
    if (!wanted()) gone.abort(new AbortError());
    tell();
  }, BEAT_MS);
  const workDir = path.join(root, "work");
  let text: FileText | undefined;
  let note: string | undefined;
  try {
    if (tries > MAX_TRIES) throw new Error("It couldn't be read: reading it stopped several times.");
    fs.rmSync(workDir, { recursive: true, force: true });
    fs.mkdirSync(workDir, { recursive: true, mode: 0o700 });
    text = await deps.textOf(
      order,
      {
        signal,
        onSpawn: deps.onSpawn ?? (() => undefined),
        workDir,
        onStage: (stage, percent) => {
          Object.assign(state, { stage, percent });
          tell();
        },
      },
      settings,
    );
  } catch (error) {
    if (!signal.aborted) note = error instanceof Error ? error.message : String(error);
  } finally {
    clearInterval(beat);
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  // Told to stop: it is read from the beginning next time, and this wasn't its fault. Or it isn't wanted any more.
  if ((!text && signal.aborted) || !wanted()) {
    settled();
    return false;
  }
  const { filePath, kind, url, uploader, thumbnail, clip, at } = order;
  const duration = text?.cut && text.seconds ? Math.round(text.seconds) : order.duration;
  saveItem(
    root,
    {
      ...{ schema: 1, id, filePath, title, kind, at },
      ...(url ? { url } : {}),
      ...(uploader ? { uploader } : {}),
      ...(thumbnail ? { thumbnail } : {}),
      ...(duration ? { duration } : {}),
      ...(clip ? { clip } : {}),
      ...(text?.cut ? { cut: true } : {}),
      ...(order.sponsorsCut ? { sponsorsCut: true } : {}),
      ...(text?.language ? { language: text.language } : {}),
      text: text?.from ?? "none",
      ...(note ? { note: note.slice(0, 300) } : {}),
    },
    text?.parts ?? [],
  );
  done();
  settled();
  return true;
}
